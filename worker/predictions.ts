// Freezes what each gameweek's prediction was made from, just before its
// deadline, so live and past matches can show expected against actual points.
// FPL overwrites form, averages and injury news as soon as games are played.
// Kept in its own small D1 database (binding PREDICTIONS), so it can't be
// crowded out by the archive. See docs/predictions.md.

import type { PredictionSnapshot } from "../shared/types";

const DRAFT = "https://draft.premierleague.com/api/";
const MAIN = "https://fantasy.premierleague.com/api/";
const USER_AGENT = "DraftyInHere/1.0 (+https://github.com/amooneywalsh/fpl-form)";
/** FPL's deadline is always 90 minutes before the first kick-off. */
const DEADLINE_MS = 90 * 60_000;
/** Start saving this long before it. Each save replaces the last, so the one that stays is the latest. */
const WINDOW_MS = 6 * 3_600_000;

export interface PredictionEnv {
  PREDICTIONS?: D1Database;
  SEASON?: string;
}

const TABLE = `CREATE TABLE IF NOT EXISTS predictions (season TEXT NOT NULL, event INTEGER NOT NULL, part TEXT NOT NULL, saved_at TEXT NOT NULL, rebuilt INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, PRIMARY KEY (season, event, part))`;

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

/** True in the six hours up to a gameweek's deadline. */
export function shouldSave(now: number, kickoffs: (string | null)[]): boolean {
  const times = kickoffs.filter((k): k is string => k !== null).map((k) => Date.parse(k));
  if (times.length === 0) return false;
  const deadline = Math.min(...times) - DEADLINE_MS;
  return now < deadline && now >= deadline - WINDOW_MS;
}

interface RawPlayer {
  id: number;
  code: number;
  form: string;
  points_per_game: string;
  chance_of_playing_next_round: number | null;
  status: string;
  ep_next?: string | null;
}

/** [form, points per game, chance of playing 0-100 or null for no doubt] by Draft player id. */
export function playersPart(raw: { elements: RawPlayer[] }): PredictionSnapshot["players"] {
  const gone = (s: string) => s === "i" || s === "s" || s === "u" || s === "n";
  return Object.fromEntries(raw.elements.map((e) => [e.id, [Number(e.form) || 0, Number(e.points_per_game) || 0, gone(e.status) ? 0 : e.chance_of_playing_next_round]]));
}

/** FPL's own forecast by player code, leaving out the zeros. */
export function forecastPart(raw: { elements: RawPlayer[] }): PredictionSnapshot["forecast"] {
  return Object.fromEntries(raw.elements.flatMap((e) => (Number(e.ep_next) ? [[e.code, Number(e.ep_next)]] : [])));
}

/**
 * The timed run. Each one saves half (our players, then FPL's forecast, turn
 * about), as the free plan allows little CPU time and both files are large.
 */
export async function savePrediction(env: PredictionEnv, when = new Date()): Promise<string> {
  const db = env.PREDICTIONS;
  if (!db) return "no database connected";
  const { next_event: event } = await get<{ next_event: number | null }>(`${DRAFT}game`);
  if (!event) return "no next gameweek";
  const fixtures = await get<{ kickoff_time: string | null }[]>(`${MAIN}fixtures/?event=${event}`);
  if (!shouldSave(when.getTime(), fixtures.map((f) => f.kickoff_time))) return "not due";
  const season = env.SEASON ?? "unknown";
  await db.prepare(TABLE).run();
  const { results } = await db.prepare("SELECT part, saved_at FROM predictions WHERE season = ? AND event = ?").bind(season, event).all<{ part: string; saved_at: string }>();
  const savedAt = (part: string) => results.find((r) => r.part === part)?.saved_at ?? "";
  const part = savedAt("players") <= savedAt("forecast") ? "players" : "forecast";
  const data = part === "players" ? playersPart(await get(`${DRAFT}bootstrap-static`)) : forecastPart(await get(`${MAIN}bootstrap-static/`));
  await db
    .prepare("INSERT OR REPLACE INTO predictions (season, event, part, saved_at, rebuilt, data) VALUES (?, ?, ?, ?, 0, ?)")
    .bind(season, event, part, when.toISOString(), JSON.stringify(data))
    .run();
  return `saved ${part} for gameweek ${event}`;
}

/** The frozen numbers for one gameweek as JSON, or null if there are none. */
export async function readPrediction(env: PredictionEnv, event: number): Promise<{ body: string; savedAt: string } | null> {
  if (!env.PREDICTIONS) return null;
  const { results } = await env.PREDICTIONS.prepare("SELECT part, saved_at, rebuilt, data FROM predictions WHERE season = ? AND event = ?")
    .bind(env.SEASON ?? "unknown", event)
    .all<{ part: string; saved_at: string; rebuilt: number; data: string }>();
  const players = results.find((r) => r.part === "players");
  if (!players) return null;
  const forecast = results.find((r) => r.part === "forecast");
  // Joined as text, so nothing large is parsed here.
  const body = `{"event":${event},"rebuilt":${players.rebuilt === 1},"players":${players.data},"forecast":${forecast?.data ?? "{}"}}`;
  return { body, savedAt: players.saved_at };
}
