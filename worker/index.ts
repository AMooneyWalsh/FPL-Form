// Cloudflare Worker: serves the built site and a small read-only API that
// fetches from the FPL Draft API, caches it, and falls back to the last good
// copy when FPL is down. See docs/architecture.md.

import { buildGameweek, type RawLive, type RawPicks } from "../shared/gameweek";
import { toPointsBreakdown, type RawExplainLive } from "../shared/scoring";
import { toLiveGameweek, type LivePicks, type RawLiveResponse } from "../shared/live";
import { SECURITY_HEADERS } from "../shared/headers";
import { archiveStatus, runArchive } from "./archive";
import { readPrediction, savePrediction } from "./predictions";
import type { GameStatus, TeamSheets, LeagueDetails, Player, PlayerMatch, PlayerSummary, PlayersPayload, Forecast, GameweekOutlook, SquadRules, UpcomingFixture } from "../shared/types";

export interface Env {
  LEAGUE_ID: string;
  DEFAULT_ENTRY_ID: string;
  /** The group's main-game FPL league; its leader is immune from a forfeit. */
  CLASSIC_LEAGUE_ID?: string;
  /** Optional: long-lived copies. The site works without it. */
  LAST_GOOD?: KVNamespace;
  /** Optional: the season archive (D1). The timed job does nothing without it. See docs/archive.md. */
  DB?: D1Database;
  /** Optional: every other league's numbers (D1). See docs/world.md. */
  WORLD?: D1Database;
  /** Optional: what each prediction was made from (D1). See docs/predictions.md. */
  PREDICTIONS?: D1Database;
  /** e.g. "2026-27": labels the archive's rows. Changes every season with LEAGUE_ID. */
  SEASON?: string;
  ASSETS: Fetcher;
}

const UPSTREAM = "https://draft.premierleague.com/api/";
const USER_AGENT = "DraftyInHere/1.0 (+https://github.com/amooneywalsh/fpl-form)";
const UPSTREAM_TIMEOUT_MS = 10_000;
/** Don't write the same key to KV more often than this (free tier limits). */
const KV_WRITE_INTERVAL_MS = 30 * 60_000;

const MINUTE = 60;
const HOUR = 60 * MINUTE;
/** Live scores while games are on. FPL itself updates about once a minute. */
const LIVE_TTL = 30;
/** Lineups don't change once the deadline passes, apart from FPL's auto-subs at the end. */
const LINEUP_TTL = 15 * MINUTE;
/** Gameweeks that are over never change, so keep them for good. */
const FOREVER = Number.POSITIVE_INFINITY;

interface Route {
  upstream: (env: Env) => string;
  /** Seconds a fresh copy is reused before asking FPL again. */
  ttl: number;
  /** Optional reshaping, e.g. to trim a huge response down. */
  transform?: (raw: string) => string;
}

// Trades and waivers happen all week, so those stay on a short timer
// regardless of whether matches are on.
export const ROUTES: Record<string, Route> = {
  game: { upstream: () => "game", ttl: MINUTE },
  league: { upstream: (env) => `league/${env.LEAGUE_ID}/details`, ttl: 2 * MINUTE },
  trades: { upstream: (env) => `draft/league/${env.LEAGUE_ID}/trades`, ttl: 2 * MINUTE },
  transactions: { upstream: (env) => `draft/league/${env.LEAGUE_ID}/transactions`, ttl: 2 * MINUTE },
  ownership: { upstream: (env) => `league/${env.LEAGUE_ID}/element-status`, ttl: 2 * MINUTE },
  draft: { upstream: (env) => `draft/${env.LEAGUE_ID}/choices`, ttl: 6 * HOUR, transform: trimDraft },
  players: { upstream: () => "bootstrap-static", ttl: HOUR, transform: trimPlayers },
  // Fixture difficulty ratings only exist on the main FPL game's API (same club ids as Draft).
  fdr: { upstream: () => FPL_FIXTURES, ttl: 6 * HOUR, transform: trimFixtures },
  // FPL's own expected points for this gameweek. Draft's ep_this is always null.
  forecast: { upstream: () => `${FPL_MAIN}bootstrap-static/`, ttl: HOUR, transform: trimForecast },
  classic: {
    upstream: (env) => `https://fantasy.premierleague.com/api/leagues-classic/${env.CLASSIC_LEAGUE_ID ?? "2757"}/standings/`,
    ttl: 30 * MINUTE,
    transform: trimClassic,
  },
};

interface Cached {
  body: string;
  fetchedAt: number;
  /** A finished gameweek: never needs fetching again. */
  final?: boolean;
}

// Per-isolate memory cache (the Cache API does nothing on workers.dev).
// KV covers "FPL is down and this isolate is new", and finished gameweeks.
const memory = new Map<string, Cached>();
const lastKvWrite = new Map<string, number>();
/**
 * When each key last failed. For a few seconds after, everyone gets the saved
 * copy (or the error) straight away, rather than each waiting for FPL to time out.
 */
const failures = new Map<string, { at: number; err: unknown }>();
const RETRY_AFTER_MS = 15_000;

export function resetCachesForTests() {
  memory.clear();
  lastKvWrite.clear();
  failures.clear();
}

/** The same text as in wrangler.jsonc "triggers". */
const PREDICTION_CRON = "5-55/10 * * * *";

export default {
  /** Every 10 minutes (wrangler.jsonc "triggers"): save what FPL has into the archive. */
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (controller.cron === PREDICTION_CRON) {
      ctx.waitUntil(savePrediction(env).then((r) => console.log(`prediction ${r}`)));
      return;
    }
    ctx.waitUntil(runArchive(env).then((r) => console.log(`archive ${r}`)));
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // One secure address: no www, no plain http (bar running it on your own machine).
    const www = url.hostname.startsWith("www.");
    const plain = url.protocol === "http:" && !LOCAL.test(url.hostname);
    if (www || plain) {
      if (www) url.hostname = url.hostname.slice(4);
      if (plain) url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    return secured(url.pathname.startsWith("/api/") ? await serveApi(request, url, env, ctx) : await servePage(request, url, env));
  },
} satisfies ExportedHandler<Env>;

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** The site itself. Unknown addresses get the home page, except a missing file, which is a plain 404. */
async function servePage(request: Request, url: URL, env: Env): Promise<Response> {
  const res = await env.ASSETS.fetch(request);
  const isFile = /\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith(".html");
  if (isFile && (res.headers.get("content-type") ?? "").startsWith("text/html")) {
    return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return res;
}

function secured(res: Response): Response {
  // Copied, as headers on a cached or asset response can't be changed.
  const out = new Response(res.body, res);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  return out;
}

async function serveApi(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== "GET") {
    return json({ error: "Read only" }, 405);
  }
  const name = url.pathname.slice("/api/".length).replace(/\/$/, "");
  if (name === "config") {
    return json({ leagueId: Number(env.LEAGUE_ID), defaultEntryId: Number(env.DEFAULT_ENTRY_ID) }, 200, 300);
  }
  const worldMatch = /^world\/([a-z]+)$/.exec(name);
  if (worldMatch) {
    return serveWorld(worldMatch[1], env);
  }
  if (name === "archive") {
    return json(await archiveStatus(env), 200, 60);
  }
  const gwMatch = /^gw\/(\d{1,2})$/.exec(name);
  if (gwMatch) {
    return serveGameweek(Number(gwMatch[1]), env, ctx);
  }
  const liveMatch = /^live\/(\d{1,2})$/.exec(name);
  if (liveMatch) {
    return serveLive(Number(liveMatch[1]), env, ctx);
  }
  const pointsMatch = /^points\/(\d{1,2})$/.exec(name);
  if (pointsMatch) {
    return servePoints(Number(pointsMatch[1]), env, ctx);
  }
  const outlookMatch = /^outlook\/(\d{1,2})$/.exec(name);
  if (outlookMatch) {
    return serveOutlook(Number(outlookMatch[1]), env, ctx);
  }
  const predictionMatch = /^prediction\/(\d{1,2})$/.exec(name);
  if (predictionMatch) {
    return servePrediction(Number(predictionMatch[1]), env);
  }
  const sheetsMatch = /^teamsheets\/(\d{1,2})$/.exec(name);
  if (sheetsMatch) {
    return serveTeamSheets(Number(sheetsMatch[1]), env, ctx);
  }
  const shirtMatch = /^shirt\/(\d{1,3})(_1)?$/.exec(name);
  if (shirtMatch) {
    return serveShirt(shirtMatch[1], !!shirtMatch[2], ctx);
  }
  const playerMatch = /^player\/(\d{1,4})$/.exec(name);
  if (playerMatch) {
    // Any league's players are the same, so the cache key leaves the league out.
    const id = playerMatch[1];
    return respond(() => cached(`player:${id}`, 10 * MINUTE, env, ctx, async () => trimPlayerSummary(await playerSummary(id))));
  }
  const route = ROUTES[name];
  if (!route) {
    return json({ error: "Not found" }, 404);
  }
  return respond(() =>
    cached(`${env.LEAGUE_ID}:${name}`, route.ttl, env, ctx, async () => {
      const raw = await fetchUpstream(route.upstream(env));
      return route.transform ? route.transform(raw) : raw;
    }),
  );
}

/**
 * Every player's points and every manager's squad for one gameweek. Past
 * gameweeks are stored for good; the current one refreshes every 2 minutes.
 */
/** Every-league stats from the GitHub collector (docs/world.md): counts, scores, adp, market, hot, profiles, records, season. */
async function serveWorld(key: string, env: Env): Promise<Response> {
  if (!env.WORLD) return json({ error: "No database" }, 503, 60);
  try {
    const row = await env.WORLD.prepare("SELECT data, updated_at FROM world_stats WHERE season = ? AND key = ?")
      .bind(env.SEASON ?? "unknown", key)
      .first<{ data: string; updated_at: string }>();
    if (!row) return json({ error: "Not collected yet" }, 404, 300);
    return new Response(`{"data":${row.data},"fetchedAt":${JSON.stringify(row.updated_at)},"stale":false}`, { headers: headers(3600) });
  } catch {
    // The table doesn't exist until the collector's first run.
    return json({ error: "Not collected yet" }, 404, 300);
  }
}

async function serveGameweek(event: number, env: Env, ctx: ExecutionContext): Promise<Response> {
  const key = `${env.LEAGUE_ID}:gw:${event}`;
  const final = await readFinal(key, env);
  if (final) return envelope(final, false, HOUR);

  return respond(async () => {
    const game = JSON.parse(
      (await cached(`${env.LEAGUE_ID}:game`, ROUTES.game.ttl, env, ctx, () => fetchUpstream("game"))).value.body,
    ) as GameStatus;
    if (event < 1 || event > game.current_event) {
      throw new NotFound("That gameweek hasn't started yet.");
    }
    const isOver = event < game.current_event;
    return cached(key, isOver ? FOREVER : 2 * MINUTE, env, ctx, async () => {
      const league = JSON.parse(
        (await cached(`${env.LEAGUE_ID}:league`, ROUTES.league.ttl, env, ctx, () => fetchUpstream(ROUTES.league.upstream(env)))).value.body,
      ) as LeagueDetails;
      const [live, ...picks] = await Promise.all([
        fetchUpstream(`event/${event}/live`),
        ...league.league_entries.map((e) => fetchUpstream(`entry/${e.entry_id}/event/${event}`)),
      ]);
      const byEntry: Record<number, RawPicks> = {};
      league.league_entries.forEach((e, i) => (byEntry[e.entry_id] = JSON.parse(picks[i]) as RawPicks));
      return JSON.stringify(buildGameweek(event, JSON.parse(live) as RawLive, byEntry));
    }, isOver);
  });
}

/**
 * Each player's points for one gameweek split by action (goals, assists,
 * cards...), for League > Scoring. One call to FPL; past gameweeks kept for good.
 */
async function servePoints(event: number, env: Env, ctx: ExecutionContext): Promise<Response> {
  // v2: adds minutes, expected stats and the clubs that played.
  const key = `${env.LEAGUE_ID}:points2:${event}`;
  const final = await readFinal(key, env);
  if (final) return envelope(final, false, HOUR);

  return respond(async () => {
    const game = JSON.parse(
      (await cached(`${env.LEAGUE_ID}:game`, ROUTES.game.ttl, env, ctx, () => fetchUpstream("game"))).value.body,
    ) as GameStatus;
    if (event < 1 || event > game.current_event) {
      throw new NotFound("That gameweek hasn't started yet.");
    }
    const isOver = event < game.current_event;
    return cached(
      key,
      isOver ? FOREVER : 2 * MINUTE,
      env,
      ctx,
      async () => JSON.stringify(toPointsBreakdown(event, JSON.parse(await fetchUpstream(`event/${event}/live`)) as RawExplainLive)),
      isOver,
    );
  });
}

/** What a gameweek's prediction was made from, frozen before its deadline. */
async function servePrediction(event: number, env: Env): Promise<Response> {
  try {
    const p = await readPrediction(env, event);
    if (!p) return json({ error: "No prediction was saved for that gameweek." }, 404, 300);
    return new Response(`{"data":${p.body},"fetchedAt":${JSON.stringify(p.savedAt)},"stale":false}`, { headers: headers(300) });
  } catch {
    return json({ error: "Couldn't read the predictions." }, 502);
  }
}

/** How many finished gameweeks count as "lately" for a player's minutes. */
const RECENT_WEEKS = 5;

/**
 * For the predictions (shared/predict.ts): each player's minutes over the last
 * five finished gameweeks, and FPL's difficulty rating for each match in this
 * one. Ratings come from the main game's full list for the gameweek, as
 * /api/fdr drops a gameweek at its deadline.
 */
async function serveOutlook(event: number, env: Env, ctx: ExecutionContext): Promise<Response> {
  return respond(async () => {
    const game = JSON.parse(
      (await cached(`${env.LEAGUE_ID}:game`, ROUTES.game.ttl, env, ctx, () => fetchUpstream("game"))).value.body,
    ) as GameStatus;
    if (event < 1 || event > game.current_event + 1) {
      throw new NotFound("No numbers for that gameweek yet.");
    }
    const last = Math.min(event - 1, game.current_event_finished ? game.current_event : game.current_event - 1);
    const weeks = Array.from({ length: RECENT_WEEKS }, (_, i) => last - i).filter((n) => n >= 1);
    return cached(`${env.LEAGUE_ID}:outlook:${event}:${last}`, 6 * HOUR, env, ctx, async () => {
      const [fixtures, ...played] = await Promise.all([
        fetchUpstream(`${FPL_MAIN}fixtures/?event=${event}`),
        ...weeks.map(async (n) => (await cached(`minutes:${n}`, 6 * HOUR, env, ctx, async () => trimMinutes(await fetchUpstream(`event/${n}/live`)))).value.body),
      ]);
      const out: GameweekOutlook = { event, minutes: {}, games: {}, difficulty: {} };
      for (const f of JSON.parse(fixtures) as { id: number; team_h_difficulty: number; team_a_difficulty: number }[]) {
        out.difficulty[f.id] = [f.team_h_difficulty, f.team_a_difficulty];
      }
      for (const body of played) {
        const week = JSON.parse(body) as Pick<GameweekOutlook, "minutes" | "games">;
        for (const key of ["minutes", "games"] as const) {
          for (const [id, n] of Object.entries(week[key])) out[key][id] = (out[key][id] ?? 0) + n;
        }
      }
      return JSON.stringify(out);
    });
  });
}

/** One gameweek's minutes per player and matches per club, from event/{n}/live. */
function trimMinutes(raw: string): string {
  const live = JSON.parse(raw) as { elements: Record<string, { stats: { minutes: number } }>; fixtures: { team_h: number; team_a: number }[] };
  const minutes: Record<string, number> = {};
  const games: Record<string, number> = {};
  for (const [id, e] of Object.entries(live.elements)) if (e.stats.minutes > 0) minutes[id] = e.stats.minutes;
  for (const f of live.fixtures) for (const t of [f.team_h, f.team_a]) games[t] = (games[t] ?? 0) + 1;
  return JSON.stringify({ minutes, games });
}

/**
 * Live scoring data for one gameweek: every player's live points and BPS,
 * the Premier League fixtures, and each manager's lineup (once the deadline
 * has passed). Refreshes every 30 seconds while games are on.
 */
async function serveLive(event: number, env: Env, ctx: ExecutionContext): Promise<Response> {
  return respond(async () => {
    const game = JSON.parse(
      (await cached(`${env.LEAGUE_ID}:game`, ROUTES.game.ttl, env, ctx, () => fetchUpstream("game"))).value.body,
    ) as GameStatus;
    if (event < 1 || event > game.current_event + 1) {
      throw new NotFound("No live data for that gameweek.");
    }
    const inPlay = event === game.current_event && !game.current_event_finished;
    // Older gameweeks are over, so their points won't move.
    const ttl = inPlay ? LIVE_TTL : event === game.current_event ? 10 * MINUTE : event < game.current_event ? 6 * HOUR : HOUR;
    return cached(`${env.LEAGUE_ID}:live:${event}`, ttl, env, ctx, async () => {
      const league = JSON.parse(
        (await cached(`${env.LEAGUE_ID}:league`, ROUTES.league.ttl, env, ctx, () => fetchUpstream(ROUTES.league.upstream(env)))).value.body,
      ) as LeagueDetails;
      const entries = league.league_entries.map((e) => e.entry_id);
      // Lineups are locked once the deadline passes, so while games are on
      // there's no need to ask for all of them every time the scores refresh.
      // A missing one (a failed request) is retried with the scores.
      const lineupTtl = (body: string) =>
        inPlay && entries.every((id) => id in (JSON.parse(body) as Record<number, LivePicks>)) ? LINEUP_TTL : 0;
      const [live, picks, mainFixtures] = await Promise.all([
        fetchUpstream(`event/${event}/live`),
        cached(`${env.LEAGUE_ID}:lineups:${event}`, lineupTtl, env, ctx, async () => {
          const raw = await Promise.all(
            // Lineups are hidden until the deadline, so a missing one isn't an error.
            entries.map((id) => fetchUpstream(`entry/${id}/event/${event}`).catch(() => null)),
          );
          const byEntry: Record<number, LivePicks> = {};
          entries.forEach((id, i) => {
            const r = raw[i];
            if (!r) return;
            const p = JSON.parse(r) as LivePicks;
            byEntry[id] = { picks: p.picks.map((x) => ({ element: x.element, position: x.position })), subs: p.subs ?? [] };
          });
          return JSON.stringify(byEntry);
        }),
        // The Draft API reports 0 minutes for matches under way; the main
        // game's fixtures (same ids) have the real minute. Optional extra.
        inPlay ? fetchUpstream(`${FPL_MAIN}fixtures/?event=${event}`).catch(() => null) : null,
      ]);
      const byEntry = JSON.parse(picks.value.body) as Record<number, LivePicks>;
      const gw = toLiveGameweek(event, JSON.parse(live) as RawLiveResponse, byEntry);
      if (mainFixtures) {
        const minutes = new Map((JSON.parse(mainFixtures) as { id: number; minutes: number }[]).map((f) => [f.id, f.minutes]));
        for (const f of gw.fixtures) if (!f.minutes && minutes.get(f.id)) f.minutes = minutes.get(f.id)!;
      }
      return JSON.stringify(gw);
    });
  });
}

// ---------------------------------------------------------------- team sheets

const PULSE = "https://footballapi.pulselive.com/football/";
/** Start asking for a match's team sheet this long before kick-off (they come out about an hour before). */
const SHEET_WINDOW_MS = 100 * 60_000;

async function fetchPulse(path: string): Promise<string> {
  // The feed answers only requests that look like they come from premierleague.com.
  const res = await fetch(PULSE + path, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", Origin: "https://www.premierleague.com" },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return res.text();
}

interface PulseFixture {
  id: number;
  status: string;
  kickoff?: { millis?: number };
  teams?: { team?: { id?: number; club?: { abbr?: string } } }[];
  teamLists?: { teamId: number; lineup?: { altIds?: { opta?: unknown } }[]; substitutes?: { altIds?: { opta?: unknown } }[] }[];
}

/**
 * Turns the Premier League's fixture details into who's starting and who's on
 * the bench. The feed's shape shifts in the hour before team news (half-filled
 * lists, missing clubs), so every field is checked and each match is read on
 * its own: one odd match never costs the others their team news.
 */
export function toTeamSheets(details: unknown[]): TeamSheets {
  const out: TeamSheets = { announced: [], players: {} };
  for (const f of details) {
    try {
      addTeamSheet(f as PulseFixture, out);
    } catch (err) {
      console.error(`Skipping an unreadable team sheet (fixture ${(f as PulseFixture | null)?.id}):`, err);
    }
  }
  return out;
}

const arr = <T>(x: T[] | undefined | null): T[] => (Array.isArray(x) ? x : []);

function playerCode(p: { altIds?: { opta?: unknown } } | null | undefined): number {
  const opta = p?.altIds?.opta;
  const n = Number(typeof opta === "string" ? opta.replace(/^p/, "") : opta);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

function addTeamSheet(f: PulseFixture, out: TeamSheets): void {
  const clubs = new Map<number, string>();
  for (const t of arr(f?.teams)) {
    const id = t?.team?.id;
    const abbr = t?.team?.club?.abbr;
    if (id != null && typeof abbr === "string") clubs.set(id, abbr);
  }
  for (const list of arr(f?.teamLists)) {
    const lineup = arr(list?.lineup);
    const club = clubs.get(list?.teamId);
    // Only trust a full XI, so a half-published list doesn't mark the rest "Not in squad".
    if (lineup.length < 11 || !club) continue;
    const starters = lineup.map(playerCode).filter(Boolean);
    if (starters.length < 11) continue;
    if (!out.announced.includes(club)) out.announced.push(club);
    for (const c of starters) out.players[c] = "start";
    for (const c of arr(list?.substitutes).map(playerCode)) if (c) out.players[c] = "bench";
  }
}

/**
 * Official team sheets for one gameweek. Only matches kicking off soon, or
 * already under way, are asked about, so most of the week this is one small
 * request. Refreshes every minute.
 */
async function serveTeamSheets(event: number, env: Env, ctx: ExecutionContext): Promise<Response> {
  return respond(async () => {
    const season = JSON.parse(
      (await cached("pulse:season", 12 * HOUR, env, ctx, () => fetchPulse("competitions/1/compseasons?page=0&pageSize=1"))).value.body,
    ) as { content: { id: number }[] };
    const seasonId = season.content[0]?.id;
    const weeks = JSON.parse(
      (await cached(`pulse:weeks:${seasonId}`, 12 * HOUR, env, ctx, () => fetchPulse(`compseasons/${seasonId}/gameweeks`))).value.body,
    ) as { gameweeks: { gameweek: number; id: number }[] };
    const week = weeks.gameweeks.find((w) => w.gameweek === event);
    if (!week) throw new NotFound("No such gameweek.");
    return cached(`pulse:sheets:${week.id}`, MINUTE, env, ctx, async () => {
      const list = JSON.parse(
        await fetchPulse(`fixtures?comps=1&compSeasons=${seasonId}&gameweeks=${week.id}&pageSize=40&altIds=true`),
      ) as { content: PulseFixture[] };
      const now = Date.now();
      const soon = arr(list.content).filter((f) => f.status !== "U" || (f.kickoff?.millis ?? Infinity) - now < SHEET_WINDOW_MS);
      // One match failing to load mustn't hide the others' team news.
      const details = await Promise.allSettled(
        soon.map(async (f) => {
          // A finished match's sheet never changes.
          const key = `pulse:fixture:${f.id}`;
          const ttl = f.status === "C" ? FOREVER : MINUTE;
          return JSON.parse((await cached(key, ttl, env, ctx, () => fetchPulse(`fixtures/${f.id}?altIds=true`))).value.body) as unknown;
        }),
      );
      return JSON.stringify(toTeamSheets(details.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []))));
    });
  });
}

/** FPL answers 404 for a player it doesn't have, which isn't the same as being down. */
async function playerSummary(id: string): Promise<string> {
  try {
    return await fetchUpstream(`element-summary/${id}`);
  } catch (err) {
    if (err instanceof UpstreamError && err.status === 404) throw new NotFound("No such player.");
    throw err;
  }
}

class NotFound extends Error {}

/** FPL answered, but not with what we asked for. */
class UpstreamError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`HTTP ${status} for ${path}`);
  }
}

interface Result {
  value: Cached;
  stale: boolean;
  ttl: number;
}

/**
 * Returns a fresh-enough copy, fetching with `load` when needed. If FPL fails,
 * falls back to the last copy we have (memory, then KV) marked stale.
 */
async function cached(
  key: string,
  /** Seconds to keep it, or a function of the body (e.g. shorter while incomplete). */
  ttl: number | ((body: string) => number),
  env: Env,
  ctx: ExecutionContext,
  load: () => Promise<string>,
  permanent = false,
): Promise<Result> {
  const now = Date.now();
  const hit = memory.get(key);
  const life = (c: Cached) => (typeof ttl === "number" ? ttl : ttl(c.body));
  if (hit && now - hit.fetchedAt < life(hit) * 1000) {
    return { value: hit, stale: false, ttl: life(hit) };
  }
  const fallBack = async (err: unknown): Promise<Result> => {
    const fallback = hit ?? (await readKv(env, key));
    if (fallback) return { value: fallback, stale: true, ttl: MINUTE };
    throw err;
  };
  const failed = failures.get(key);
  if (failed && now - failed.at < RETRY_AFTER_MS) return fallBack(failed.err);
  try {
    const fresh: Cached = permanent ? { body: await load(), fetchedAt: now, final: true } : { body: await load(), fetchedAt: now };
    memory.set(key, fresh);
    failures.delete(key);
    if (env.LAST_GOOD && (permanent || now - (lastKvWrite.get(key) ?? 0) > KV_WRITE_INTERVAL_MS)) {
      lastKvWrite.set(key, now);
      ctx.waitUntil(env.LAST_GOOD.put(key, JSON.stringify(fresh)).catch(() => {}));
    }
    return { value: fresh, stale: false, ttl: life(fresh) };
  } catch (err) {
    console.error(`Loading ${key} failed:`, err);
    failures.set(key, { at: now, err });
    return fallBack(err);
  }
}

async function respond(get: () => Promise<Result>): Promise<Response> {
  try {
    const { value, stale, ttl } = await get();
    // Let the browser keep it only for as long as we would, so a phone never
    // holds on to a copy that's older than the one we'd serve.
    const left = Math.ceil(ttl - (Date.now() - value.fetchedAt) / 1000);
    return envelope(value, stale, Math.max(0, left));
  } catch (err) {
    if (err instanceof NotFound) return json({ error: err.message }, 404);
    return json({ error: "FPL is not responding and there is no saved copy yet." }, 502);
  }
}

/**
 * Club shirt images, passed through from FPL's image server so the browser
 * loads them from our own address (some phones block FPL's image host).
 * Cached at Cloudflare's edge for a week.
 */
async function serveShirt(code: string, keeper: boolean, ctx: ExecutionContext): Promise<Response> {
  const src = `https://fantasy.premierleague.com/dist/img/shirts/standard/shirt_${code}${keeper ? "_1" : ""}-66.png`;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(src);
  const hit = await cache?.match(key);
  if (hit) return hit;
  try {
    const res = await fetch(src, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    // Only "there's no such shirt" is worth remembering; anything else may be a blip.
    if (!res.ok && res.status !== 404) return json({ error: "No shirt" }, 502);
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) {
      return json({ error: "No shirt" }, 404, 3600);
    }
    const out = new Response(res.body, {
      headers: { "Content-Type": res.headers.get("content-type")!, "Cache-Control": "public, max-age=604800" },
    });
    if (cache) ctx.waitUntil(cache.put(key, out.clone()));
    return out;
  } catch {
    return json({ error: "No shirt" }, 502);
  }
}

async function fetchUpstream(path: string): Promise<string> {
  const res = await fetch(path.startsWith("https://") ? path : UPSTREAM + path, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new UpstreamError(res.status, path);
  }
  const body = await res.text();
  // FPL sometimes answers with an HTML maintenance page. Only keep real JSON.
  const parsed: unknown = JSON.parse(body);
  if (parsed === null || typeof parsed !== "object") {
    throw new Error(`Unexpected response shape for ${path}`);
  }
  return body;
}

async function readKv(env: Env, key: string): Promise<Cached | null> {
  if (!env.LAST_GOOD) return null;
  try {
    const raw = await env.LAST_GOOD.get(key);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

async function readFinal(key: string, env: Env): Promise<Cached | null> {
  const hit = memory.get(key);
  if (hit?.final) return hit;
  const stored = await readKv(env, key);
  if (stored?.final) {
    memory.set(key, stored);
    return stored;
  }
  return null;
}

// ---------------------------------------------------------------- trimming

const POSITIONS = { 1: "GKP", 2: "DEF", 3: "MID", 4: "FWD" } as const;

interface RawBootstrap {
  elements: {
    id: number;
    web_name: string;
    first_name: string;
    second_name: string;
    team: number;
    code: number;
    element_type: 1 | 2 | 3 | 4;
    total_points: number;
    draft_rank: number;
    status: string;
    news: string;
    chance_of_playing_next_round: number | null;
    form: string;
    points_per_game: string;
    ep_next: string | null;
    minutes: number;
    starts: number;
    expected_goals: string;
    expected_assists: string;
    penalties_order: number | null;
    added?: string;
  }[];
  teams: { id: number; short_name: string; code: number }[];
  settings: { squad: Record<string, number>; scoring?: Record<string, number> };
  fixtures?: Record<string, { event: number; team_h: number; team_a: number; kickoff_time: string | null }[]>;
  events?: { data: { id: number; finished: boolean; deadline_time: string; trades_time: string; waivers_time: string }[] };
}

function scoringByPos(scoring: Record<string, number>, prefix: string): Record<Player["position"], number> {
  return Object.fromEntries(Object.values(POSITIONS).map((pos) => [pos, scoring[`${prefix}${pos}`] ?? 0])) as Record<Player["position"], number>;
}

/** bootstrap-static is ~1 MB; phones only need a few fields per player,
 * plus the squad rules. */
export function trimPlayers(raw: string): string {
  const b = JSON.parse(raw) as RawBootstrap;
  const teams = new Map(b.teams.map((t) => [t.id, t.short_name]));
  const codes = new Map(b.teams.map((t) => [t.id, t.code]));
  const players: Player[] = b.elements.map((e) => ({
    id: e.id,
    name: e.web_name,
    fullName: `${e.first_name} ${e.second_name}`,
    team: teams.get(e.team) ?? "",
    teamId: e.team,
    teamCode: codes.get(e.team) ?? 0,
    code: e.code,
    position: POSITIONS[e.element_type],
    totalPoints: e.total_points,
    draftRank: e.draft_rank,
    status: e.status,
    news: e.news ?? "",
    chanceNext: e.chance_of_playing_next_round ?? null,
    form: Number(e.form) || 0,
    pointsPerGame: Number(e.points_per_game) || 0,
    expectedNext: e.ep_next === null || e.ep_next === undefined ? null : Number(e.ep_next),
    minutes: e.minutes,
    starts: e.starts,
    xg: Number(e.expected_goals) || 0,
    xa: Number(e.expected_assists) || 0,
    penaltiesOrder: e.penalties_order ?? null,
    added: e.added,
  }));
  const fixtures = Object.values(b.fixtures ?? {})
    .flat()
    .map((f) => ({ event: f.event, home: f.team_h, away: f.team_a, kickoff: f.kickoff_time }));
  const sq = b.settings.squad;
  const byPos = (prefix: string) =>
    Object.fromEntries(Object.values(POSITIONS).map((pos) => [pos, sq[`${prefix}${pos}`]])) as SquadRules["select"];
  const payload: PlayersPayload = {
    players,
    rules: {
      play: sq.play,
      select: byPos("select_"),
      minPlay: byPos("min_play_"),
      maxPlay: byPos("max_play_"),
      ...(b.settings.scoring && "defensive_contribution_limit_DEF" in b.settings.scoring
        ? {
            defcon: {
              limit: scoringByPos(b.settings.scoring, "defensive_contribution_limit_"),
              points: scoringByPos(b.settings.scoring, "defensive_contribution_"),
            },
          }
        : {}),
    },
    fixtures,
    deadlines: (b.events?.data ?? [])
      .filter((e) => !e.finished)
      .map((e) => ({ event: e.id, trades: e.trades_time, waivers: e.waivers_time, team: e.deadline_time })),
  };
  return JSON.stringify(payload);
}

const FPL_MAIN = "https://fantasy.premierleague.com/api/";
const FPL_FIXTURES = `${FPL_MAIN}fixtures/?future=1`;

/** Main-game fixtures still to be played, with FPL's 1-5 difficulty for each side. */
/** One player's matches this season for his page, keeping only what it shows. */
export function trimPlayerSummary(raw: string): string {
  const { history = [] } = JSON.parse(raw) as { history?: Record<string, unknown>[] };
  const n = (v: unknown) => Number(v ?? 0) || 0;
  const matches: PlayerMatch[] = history.map((h) => ({
    event: n(h.event),
    detail: String(h.detail ?? ""),
    opponent: n(h.opponent_team),
    points: n(h.total_points),
    minutes: n(h.minutes),
    goals: n(h.goals_scored),
    assists: n(h.assists),
    cleanSheets: n(h.clean_sheets),
    goalsConceded: n(h.goals_conceded),
    saves: n(h.saves),
    bonus: n(h.bonus),
    bps: n(h.bps),
    defcon: n(h.defensive_contribution),
    yellow: n(h.yellow_cards),
    red: n(h.red_cards),
    ownGoals: n(h.own_goals),
    penaltiesSaved: n(h.penalties_saved),
    penaltiesMissed: n(h.penalties_missed),
    xg: n(h.expected_goals),
    xa: n(h.expected_assists),
  }));
  matches.sort((a, b) => a.event - b.event);
  return JSON.stringify({ matches } satisfies PlayerSummary);
}

export function trimFixtures(raw: string): string {
  const list = JSON.parse(raw) as {
    event: number | null;
    team_h: number;
    team_a: number;
    team_h_difficulty: number;
    team_a_difficulty: number;
    kickoff_time: string | null;
  }[];
  if (!Array.isArray(list)) throw new Error("Unexpected fixtures shape");
  const fixtures: UpcomingFixture[] = list
    .filter((f) => f.event !== null)
    .map((f) => ({
      event: f.event as number,
      home: f.team_h,
      away: f.team_a,
      kickoff: f.kickoff_time,
      homeDifficulty: f.team_h_difficulty,
      awayDifficulty: f.team_a_difficulty,
    }));
  return JSON.stringify({ fixtures });
}

/**
 * FPL's forecast points for the current gameweek and the next, keyed by player code (the
 * main game's player ids don't always match Draft's; codes do).
 */
export function trimForecast(raw: string): string {
  const b = JSON.parse(raw) as {
    events?: { id: number; is_current: boolean; is_next?: boolean }[];
    elements?: { code: number; ep_this: string | null; ep_next?: string | null }[];
  };
  if (!Array.isArray(b.elements) || !Array.isArray(b.events)) throw new Error("Unexpected bootstrap shape");
  const event = b.events.find((e) => e.is_current)?.id ?? null;
  const nextEvent = b.events.find((e) => e.is_next)?.id;
  const pointsFrom = (key: "ep_this" | "ep_next") => {
    const points: Record<string, number> = {};
    for (const e of b.elements ?? []) {
      const raw = e[key];
      if (raw === null || raw === undefined) continue;
      const n = Number(raw);
      if (Number.isFinite(n)) points[e.code] = n;
    }
    return points;
  };
  return JSON.stringify({
    event,
    points: pointsFrom("ep_this"),
    ...(nextEvent === undefined ? {} : { next: { event: nextEvent, points: pointsFrom("ep_next") } }),
  } satisfies Forecast);
}

/** The main-game league table, cut down to name, rank and total. */
export function trimClassic(raw: string): string {
  const d = JSON.parse(raw) as { standings?: { results?: { player_name: string; rank: number; total: number }[] } };
  const results = d.standings?.results;
  if (!Array.isArray(results)) throw new Error("Unexpected classic league shape");
  return JSON.stringify({ standings: results.map((r) => ({ name: r.player_name, rank: r.rank, total: r.total })) });
}

/** The choices endpoint also carries every player's status; keep just the picks. */
function trimDraft(raw: string): string {
  const d = JSON.parse(raw) as { choices: unknown[] };
  return JSON.stringify({ choices: d.choices });
}

// ---------------------------------------------------------------- responses

function envelope(c: Cached, stale: boolean, maxAge: number): Response {
  // Built by hand so large responses aren't parsed and re-serialised.
  const body = `{"fetchedAt":${JSON.stringify(new Date(c.fetchedAt).toISOString())},"stale":${stale},"data":${c.body}}`;
  return new Response(body, { headers: headers(Math.min(maxAge, MINUTE)) });
}

function json(value: unknown, status = 200, maxAge = 0): Response {
  return new Response(JSON.stringify(value), { status, headers: headers(maxAge) });
}

function headers(maxAge: number): HeadersInit {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": maxAge > 0 ? `public, max-age=${maxAge}` : "no-store",
  };
}
