import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bootstrap from "../fixtures/bootstrap-static.json";
import classic from "../fixtures/classic-2757.json";
import elementSummary from "../fixtures/element-summary-1.json";
import type { PlayerSummary } from "../shared/types";
import worker, { resetCachesForTests, toTeamSheets, trimClassic, trimForecast, trimPlayerSummary, trimPlayers, type Env } from "./index";

class FakeKv {
  store = new Map<string, string>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async put(key: string, value: string) {
    this.store.set(key, value);
  }
}

function makeEnv(kv?: FakeKv): Env {
  return {
    LEAGUE_ID: "634",
    DEFAULT_ENTRY_ID: "1412",
    LAST_GOOD: kv as unknown as KVNamespace,
    ASSETS: { fetch: async () => new Response("<html>site</html>") } as unknown as Fetcher,
  };
}

const waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} } as unknown as ExecutionContext;

function get(path: string, env: Env) {
  return worker.fetch(new Request(`https://example.test${path}`), env, ctx);
}

const upstream = vi.fn<typeof fetch>();

beforeEach(() => {
  resetCachesForTests();
  upstream.mockReset();
  vi.stubGlobal("fetch", upstream);
  vi.useFakeTimers({ now: new Date("2026-09-30T12:00:00Z"), toFake: ["Date"] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("worker", () => {
  it("serves the site for non-API paths", async () => {
    const res = await get("/", makeEnv());
    expect(await res.text()).toContain("site");
  });

  it("returns config from settings", async () => {
    const res = await get("/api/config", makeEnv());
    expect(await res.json()).toEqual({ leagueId: 634, defaultEntryId: 1412 });
  });

  it("fetches the right FPL address and wraps the data", async () => {
    upstream.mockResolvedValueOnce(new Response('{"trades":[]}'));
    const res = await get("/api/trades", makeEnv());
    expect(upstream.mock.calls[0][0]).toBe("https://draft.premierleague.com/api/draft/league/634/trades");
    expect(await res.json()).toEqual({ fetchedAt: "2026-09-30T12:00:00.000Z", stale: false, data: { trades: [] } });
  });

  it("reuses a fresh copy instead of asking FPL again", async () => {
    upstream.mockResolvedValue(new Response('{"a":1}'));
    const env = makeEnv();
    await get("/api/trades", env);
    await get("/api/trades", env);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("asks FPL again once the copy is too old", async () => {
    upstream.mockImplementation(async () => new Response('{"a":1}'));
    const env = makeEnv();
    await get("/api/trades", env);
    vi.setSystemTime(new Date("2026-09-30T12:03:00Z"));
    await get("/api/trades", env);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("serves the old copy marked stale when FPL fails", async () => {
    upstream.mockResolvedValueOnce(new Response('{"a":1}'));
    const env = makeEnv();
    await get("/api/trades", env);
    vi.setSystemTime(new Date("2026-09-30T12:03:00Z"));
    upstream.mockResolvedValueOnce(new Response("<html>maintenance</html>", { status: 200 }));
    const res = await get("/api/trades", env);
    const body = (await res.json()) as { stale: boolean; data: unknown };
    expect(body.stale).toBe(true);
    expect(body.data).toEqual({ a: 1 });
  });

  it("falls back to the saved KV copy in a fresh isolate", async () => {
    const kv = new FakeKv();
    upstream.mockResolvedValueOnce(new Response('{"a":1}'));
    await get("/api/trades", makeEnv(kv));
    await Promise.all(waits);
    expect(kv.store.has("634:trades")).toBe(true);

    resetCachesForTests();
    upstream.mockRejectedValueOnce(new Error("network down"));
    const res = await get("/api/trades", makeEnv(kv));
    expect(((await res.json()) as { stale: boolean }).stale).toBe(true);
  });

  it("says so clearly when FPL is down and nothing is saved", async () => {
    upstream.mockRejectedValueOnce(new Error("network down"));
    const res = await get("/api/trades", makeEnv());
    expect(res.status).toBe(502);
  });

  it("rejects unknown routes and writes", async () => {
    expect((await get("/api/nope", makeEnv())).status).toBe(404);
    const post = await worker.fetch(new Request("https://example.test/api/trades", { method: "POST" }), makeEnv(), ctx);
    expect(post.status).toBe(405);
  });
});

describe("gameweek route", () => {
  const league = {
    league: { id: 634 },
    league_entries: [
      { id: 1, entry_id: 11 },
      { id: 2, entry_id: 22 },
    ],
    matches: [],
  };
  const live = { elements: { "5": { stats: { total_points: 7, minutes: 90 } } } };
  const picks = (el: number) => ({ picks: [{ element: el, position: 1 }], subs: [] });

  function fakeFpl(currentEvent: number) {
    upstream.mockImplementation(async (input) => {
      const path = String(input).replace("https://draft.premierleague.com/api/", "");
      if (path === "game") return new Response(JSON.stringify({ current_event: currentEvent }));
      if (path === "league/634/details") return new Response(JSON.stringify(league));
      if (/^event\/\d+\/live$/.test(path)) return new Response(JSON.stringify(live));
      if (path.startsWith("entry/11/")) return new Response(JSON.stringify(picks(5)));
      if (path.startsWith("entry/22/")) return new Response(JSON.stringify(picks(6)));
      return new Response("nope", { status: 404 });
    });
  }

  it("builds points and squads for every manager", async () => {
    fakeFpl(3);
    const res = await get("/api/gw/2", makeEnv());
    const body = (await res.json()) as { data: { event: number; points: Record<string, number>; squads: Record<string, unknown> } };
    expect(body.data.event).toBe(2);
    expect(body.data.points).toEqual({ "5": 7 });
    expect(body.data.squads).toEqual({ "11": { played: [5], bench: [] }, "22": { played: [6], bench: [] } });
  });

  it("keeps a finished gameweek for good, even after the memory cache is gone", async () => {
    const kv = new FakeKv();
    fakeFpl(3);
    await get("/api/gw/2", makeEnv(kv));
    await Promise.all(waits);
    resetCachesForTests();
    upstream.mockReset();
    vi.setSystemTime(new Date("2026-12-30T12:00:00Z"));
    const res = await get("/api/gw/2", makeEnv(kv));
    expect(res.status).toBe(200);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("refreshes the gameweek that's still going", async () => {
    fakeFpl(3);
    const env = makeEnv();
    await get("/api/gw/3", env);
    const calls = upstream.mock.calls.length;
    vi.setSystemTime(new Date("2026-09-30T12:03:00Z"));
    await get("/api/gw/3", env);
    expect(upstream.mock.calls.length).toBeGreaterThan(calls);
  });

  it("says no to gameweeks that haven't started", async () => {
    fakeFpl(3);
    expect((await get("/api/gw/4", makeEnv())).status).toBe(404);
  });
});

describe("trimPlayers", () => {
  it("shrinks the 1 MB player list to what the site needs", () => {
    const raw = JSON.stringify(bootstrap);
    const trimmed = trimPlayers(raw);
    // Form, injury news and fixtures make it bigger, but still well under a quarter.
    expect(trimmed.length).toBeLessThan(raw.length / 4);
    const { players, rules } = JSON.parse(trimmed) as {
      players: { id: number; name: string; team: string; teamCode: number; position: string }[];
      rules: unknown;
    };
    expect(players.length).toBe(bootstrap.elements.length);
    expect(players.find((p) => p.name === "Saka")).toMatchObject({ team: "ARS", teamCode: 3, position: "MID" });
    // Injury news and form come through for waiver suggestions.
    expect(players.find((p) => p.name === "White")).toMatchObject({ status: "d", chanceNext: 75 });
    expect(typeof (players[0] as unknown as { form: number }).form).toBe("number");
    expect((JSON.parse(trimmed) as { fixtures: unknown[] }).fixtures.length).toBeGreaterThan(0);
    expect(rules).toEqual({
      play: 11,
      select: { GKP: 2, DEF: 5, MID: 5, FWD: 3 },
      minPlay: { GKP: 1, DEF: 3, MID: 2, FWD: 1 },
      maxPlay: { GKP: 1, DEF: 5, MID: 5, FWD: 3 },
      defcon: {
        limit: { GKP: 0, DEF: 10, MID: 12, FWD: 12 },
        points: { GKP: 0, DEF: 2, MID: 2, FWD: 2 },
      },
    });
  });
});

describe("addresses and headers", () => {
  const ask = (url: string, env = makeEnv()) => worker.fetch(new Request(url), env, ctx);

  it("sends plain http to https, keeping the address", async () => {
    const res = await ask("http://draftyinhere.com/?a=1");
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://draftyinhere.com/?a=1");
  });

  it("fixes www and http in one step", async () => {
    expect((await ask("http://www.draftyinhere.com/")).headers.get("location")).toBe("https://draftyinhere.com/");
  });

  it("leaves a copy running on your own machine alone", async () => {
    expect((await ask("http://localhost:8787/")).status).toBe(200);
  });

  it("puts the security headers on pages and answers", async () => {
    for (const path of ["/", "/api/config", "/api/nope"]) {
      const res = await get(path, makeEnv());
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("content-security-policy"), path).toContain("default-src 'self'");
      expect(res.headers.get("strict-transport-security"), path).toBeTruthy();
    }
  });

  it("says not found for a missing file, but serves the site for any other address", async () => {
    const home = new Response("<html>site</html>", { headers: { "content-type": "text/html" } });
    const env = { ...makeEnv(), ASSETS: { fetch: async () => home.clone() } as unknown as Fetcher };
    expect((await get("/assets/old-abc123.js", env)).status).toBe(404);
    expect((await get("/anything", env)).status).toBe(200);
  });
});

describe("when FPL misbehaves", () => {
  it("says a player doesn't exist rather than that FPL is down", async () => {
    upstream.mockResolvedValue(new Response('{"detail":"No"}', { status: 404 }));
    const res = await get("/api/player/9999", makeEnv());
    expect(res.status).toBe(404);
  });

  it("doesn't make everyone wait for it: one try, then the same answer for 15 seconds", async () => {
    upstream.mockRejectedValue(new Error("timeout"));
    const env = makeEnv();
    expect((await get("/api/game", env)).status).toBe(502);
    expect((await get("/api/game", env)).status).toBe(502);
    expect(upstream).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 16_000);
    await get("/api/game", env);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("only remembers a missing shirt when there really isn't one", async () => {
    upstream.mockResolvedValueOnce(new Response("", { status: 503 }));
    expect((await get("/api/shirt/3", makeEnv())).headers.get("cache-control")).toBe("no-store");
    upstream.mockResolvedValueOnce(new Response("", { status: 404 }));
    expect((await get("/api/shirt/3", makeEnv())).headers.get("cache-control")).toContain("3600");
  });
});

describe("www", () => {
  it("redirects to the bare domain, keeping the path", async () => {
    const res = await worker.fetch(new Request("https://www.draftyinhere.com/"), makeEnv(), ctx);
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("https://draftyinhere.com/");
    const api = await worker.fetch(new Request("https://www.draftyinhere.com/api/game"), makeEnv(), ctx);
    expect(api.headers.get("Location")).toBe("https://draftyinhere.com/api/game");
  });
});

describe("live route", () => {
  const league = { league: { id: 634 }, league_entries: [{ id: 1, entry_id: 11 }, { id: 2, entry_id: 22 }], matches: [] };
  const live = {
    elements: {
      "5": {
        stats: { minutes: 90, total_points: 7, bonus: 0, bps: 30, starts: 1, goals_scored: 1 },
        explain: [[[{ stat: "minutes", value: 90, points: 2 }, { stat: "goals_scored", value: 1, points: 5 }], 9]],
      },
    },
    fixtures: [
      {
        id: 9, kickoff_time: "2026-10-10T11:30:00Z", started: true, finished: false, finished_provisional: false, minutes: 60,
        team_h: 1, team_a: 2, team_h_score: 1, team_a_score: 0,
        stats: [{ s: "bps", h: [{ element: 5, value: 30 }], a: [] }, { s: "bonus", h: [], a: [] }, { s: "goals_scored", h: [{ element: 5, value: 1 }], a: [] }],
      },
    ],
  };

  function fakeFpl(game: object, picksFor: (entry: string) => Response) {
    upstream.mockImplementation(async (input) => {
      const path = String(input).replace("https://draft.premierleague.com/api/", "");
      if (path === "game") return new Response(JSON.stringify(game));
      if (path === "league/634/details") return new Response(JSON.stringify(league));
      if (/^event\/\d+\/live$/.test(path)) return new Response(JSON.stringify(live));
      const m = /^entry\/(\d+)\//.exec(path);
      if (m) return picksFor(m[1]);
      return new Response("nope", { status: 404 });
    });
  }

  it("serves recent minutes and match difficulty for the predictions", async () => {
    upstream.mockImplementation(async (input) => {
      const path = String(input);
      if (path.endsWith("/game")) return new Response(JSON.stringify({ current_event: 7, current_event_finished: false }));
      if (path.endsWith("fixtures/?event=8")) return new Response(JSON.stringify([{ id: 71, team_h_difficulty: 2, team_a_difficulty: 4 }]));
      if (/event\/\d+\/live$/.test(path)) return new Response(JSON.stringify(live));
      return new Response("nope", { status: 404 });
    });
    const env = makeEnv();
    const body = (await (await get("/api/outlook/8", env)).json()) as { data: unknown };
    // Gameweek 7 is still on, so the last five finished are 2 to 6.
    expect(body.data).toEqual({ event: 8, minutes: { "5": 450 }, games: { "1": 5, "2": 5 }, difficulty: { "71": [2, 4] } });
    expect(upstream.mock.calls.some(([u]) => String(u).endsWith("event/7/live"))).toBe(false);
    expect((await get("/api/outlook/9", env)).status).toBe(404);
  });

  it("serves a saved prediction, and says so when there isn't one", async () => {
    const rows = [
      { part: "forecast", saved_at: "a", rebuilt: 0, data: '{"50":4.5}' },
      { part: "players", saved_at: "b", rebuilt: 0, data: '{"5":[3,4,null]}' },
    ];
    const db = { prepare: () => ({ bind: (_s: string, n: number) => ({ all: async () => ({ results: n === 7 ? rows : [] }) }) }) };
    const env = { ...makeEnv(), PREDICTIONS: db as unknown as D1Database };
    const body = (await (await get("/api/prediction/7", env)).json()) as { data: unknown };
    expect(body.data).toEqual({ event: 7, rebuilt: false, players: { "5": [3, 4, null] }, forecast: { "50": 4.5 } });
    expect((await get("/api/prediction/3", env)).status).toBe(404);
    expect((await get("/api/prediction/7", makeEnv())).status).toBe(404);
  });

  it("returns trimmed live data with every manager's lineup", async () => {
    fakeFpl({ current_event: 6, current_event_finished: false }, () =>
      new Response(JSON.stringify({ picks: [{ element: 5, position: 1, multiplier: 1 }], subs: [] })),
    );
    const body = (await (await get("/api/live/6", makeEnv())).json()) as { data: Record<string, any> };
    expect(body.data.elements).toEqual({
      "5": {
        minutes: 90, points: 7, bonus: 0, bps: 30, starts: 1,
        stats: { minutes: 90, goals_scored: 1 },
        breakdown: [["minutes", 90, 2], ["goals_scored", 1, 5]],
      },
    });
    expect(body.data.fixtures[0]).toMatchObject({
      id: 9, started: true, bonusConfirmed: false, bps: [{ element: 5, value: 30 }],
      events: { goals_scored: [{ element: 5, value: 1, home: true }] },
    });
    expect(Object.keys(body.data.picks)).toEqual(["11", "22"]);
    expect(body.data.picks["11"].picks).toEqual([{ element: 5, position: 1 }]);
  });

  it("still works before the deadline, when lineups are hidden", async () => {
    fakeFpl({ current_event: 5, current_event_finished: true }, () => new Response("Not found", { status: 404 }));
    const res = await get("/api/live/6", makeEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { picks: object } };
    expect(body.data.picks).toEqual({});
  });

  const paths = () => upstream.mock.calls.map(([input]) => String(input).replace("https://draft.premierleague.com/api/", ""));

  it("refreshes scores every 30 seconds while games are on, but not the locked lineups", async () => {
    fakeFpl({ current_event: 6, current_event_finished: false }, () =>
      new Response(JSON.stringify({ picks: [], subs: [] })),
    );
    const env = makeEnv();
    await get("/api/live/6", env);
    vi.setSystemTime(new Date("2026-09-30T12:00:20Z"));
    await get("/api/live/6", env);
    expect(paths().filter((p) => p === "event/6/live")).toHaveLength(1);
    upstream.mockClear();
    vi.setSystemTime(new Date("2026-09-30T12:00:40Z"));
    await get("/api/live/6", env);
    // Scores and the main game's match minutes; the lineups come from the cache.
    expect(paths().sort()).toEqual(["event/6/live", "https://fantasy.premierleague.com/api/fixtures/?event=6"]);
  });

  it("keeps asking for a lineup that failed to load", async () => {
    let failing = true;
    fakeFpl({ current_event: 6, current_event_finished: false }, (entry) =>
      entry === "22" && failing
        ? new Response("busy", { status: 503 })
        : new Response(JSON.stringify({ picks: [{ element: 5, position: 1 }], subs: [] })),
    );
    const env = makeEnv();
    await get("/api/live/6", env);
    failing = false;
    vi.setSystemTime(new Date("2026-09-30T12:00:40Z"));
    const body = (await (await get("/api/live/6", env)).json()) as { data: { picks: object } };
    expect(Object.keys(body.data.picks)).toEqual(["11", "22"]);
  });

  it("tells the browser to keep a copy only as long as the server would", async () => {
    fakeFpl({ current_event: 6, current_event_finished: false }, () =>
      new Response(JSON.stringify({ picks: [], subs: [] })),
    );
    const env = makeEnv();
    expect((await get("/api/live/6", env)).headers.get("Cache-Control")).toBe("public, max-age=30");
    vi.setSystemTime(new Date("2026-09-30T12:00:20Z"));
    expect((await get("/api/live/6", env)).headers.get("Cache-Control")).toBe("public, max-age=10");
  });

  it("takes the match minute from the main game, as the Draft API sends 0", async () => {
    const zero = { ...live, fixtures: [{ ...live.fixtures[0], minutes: 0 }] };
    upstream.mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://fantasy.premierleague.com/api/fixtures/?event=6") return new Response(JSON.stringify([{ id: 9, minutes: 63 }]));
      const path = url.replace("https://draft.premierleague.com/api/", "");
      if (path === "game") return new Response(JSON.stringify({ current_event: 6, current_event_finished: false }));
      if (path === "league/634/details") return new Response(JSON.stringify(league));
      if (/^event\/\d+\/live$/.test(path)) return new Response(JSON.stringify(zero));
      return new Response(JSON.stringify({ picks: [], subs: [] }));
    });
    const body = (await (await get("/api/live/6", makeEnv())).json()) as { data: { fixtures: { minutes: number }[] } };
    expect(body.data.fixtures[0].minutes).toBe(63);
  });

  it("refuses gameweeks too far ahead", async () => {
    fakeFpl({ current_event: 5, current_event_finished: true }, () => new Response("{}"));
    expect((await get("/api/live/9", makeEnv())).status).toBe(404);
  });
});

describe("trimClassic", () => {
  it("keeps name, rank and total for every manager", () => {
    const out = JSON.parse(trimClassic(JSON.stringify(classic)));
    expect(out.standings).toHaveLength(14);
    expect(Object.keys(out.standings[0]).sort()).toEqual(["name", "rank", "total"]);
    expect(out.standings[0].rank).toBe(1);
  });
});

describe("trimForecast", () => {
  it("keeps FPL's expected points for the current gameweek by player code", () => {
    const raw = {
      events: [{ id: 15, is_current: false }, { id: 16, is_current: true }],
      elements: [
        { code: 111, ep_this: "5.5" },
        { code: 222, ep_this: null },
        { code: 333, ep_this: "0.0" },
      ],
    };
    expect(JSON.parse(trimForecast(JSON.stringify(raw)))).toEqual({ event: 16, points: { "111": 5.5, "333": 0 } });
  });

  it("adds the next gameweek's when there is one", () => {
    const raw = {
      events: [{ id: 16, is_current: true, is_next: false }, { id: 17, is_current: false, is_next: true }],
      elements: [{ code: 111, ep_this: "5.5", ep_next: "4.1" }, { code: 222, ep_this: "1.0", ep_next: null }],
    };
    expect(JSON.parse(trimForecast(JSON.stringify(raw)))).toEqual({
      event: 16,
      points: { "111": 5.5, "222": 1 },
      next: { event: 17, points: { "111": 4.1 } },
    });
  });
});

describe("team sheets route", () => {
  const player = (code: number) => ({ altIds: { opta: `p${code}` } });
  const eleven = (from: number) => Array.from({ length: 11 }, (_, i) => player(from + i));
  const fixture = (id: number, status: string, kickoff: string, withLists: boolean) => ({
    id,
    status,
    kickoff: { millis: Date.parse(kickoff) },
    teams: [{ team: { id: 1, club: { abbr: "ARS" } } }, { team: { id: 2, club: { abbr: "LEE" } } }],
    ...(withLists
      ? {
          teamLists: [
            { teamId: 1, lineup: eleven(101), substitutes: [player(150)] },
            { teamId: 2, lineup: eleven(201), substitutes: [] },
          ],
        }
      : {}),
  });

  function fakePulse(fixtures: object[], details: Record<number, object>) {
    upstream.mockImplementation(async (input) => {
      const url = String(input).replace("https://footballapi.pulselive.com/football/", "");
      if (url.startsWith("competitions/1/compseasons")) return new Response(JSON.stringify({ content: [{ id: 841 }] }));
      if (url === "compseasons/841/gameweeks") return new Response(JSON.stringify({ gameweeks: [{ gameweek: 6, id: 19766 }] }));
      if (url.startsWith("fixtures?")) return new Response(JSON.stringify({ content: fixtures }));
      const m = /^fixtures\/(\d+)/.exec(url);
      if (m) return new Response(JSON.stringify(details[Number(m[1])]));
      return new Response("nope", { status: 404 });
    });
  }

  it("lists who starts and who's on the bench once a sheet is out", async () => {
    const f = fixture(9, "U", "2026-09-30T13:00:00Z", true);
    fakePulse([f], { 9: f });
    const body = (await (await get("/api/teamsheets/6", makeEnv())).json()) as { data: Record<string, any> };
    expect(body.data.announced).toEqual(["ARS", "LEE"]);
    expect(body.data.players[101]).toBe("start");
    expect(body.data.players[111]).toBe("start");
    expect(body.data.players[150]).toBe("bench");
    expect(body.data.players[211]).toBe("start");
    expect(Object.keys(body.data.players)).toHaveLength(23);
  });

  it("doesn't ask about matches that are hours away", async () => {
    const f = fixture(9, "U", "2026-09-30T18:00:00Z", true);
    fakePulse([f], { 9: f });
    const body = (await (await get("/api/teamsheets/6", makeEnv())).json()) as { data: Record<string, any> };
    expect(body.data).toEqual({ announced: [], players: {} });
    expect(upstream.mock.calls.some(([u]) => /fixtures\/9/.test(String(u)))).toBe(false);
  });

  it("shows nothing for a match whose sheet isn't out yet", async () => {
    const f = fixture(9, "U", "2026-09-30T12:30:00Z", false);
    fakePulse([f], { 9: f });
    const body = (await (await get("/api/teamsheets/6", makeEnv())).json()) as { data: Record<string, any> };
    expect(body.data).toEqual({ announced: [], players: {} });
  });
});

describe("toTeamSheets", () => {
  const xi = (start: number) => Array.from({ length: 11 }, (_, i) => ({ altIds: { opta: `p${start + i}` } }));
  const teams = [
    { team: { id: 1, club: { abbr: "ARS" } } },
    { team: { id: 2, club: { abbr: "CHE" } } },
  ];
  const good = { id: 10, teams, teamLists: [{ teamId: 1, lineup: xi(100), substitutes: [{ altIds: { opta: "p200" } }] }] };

  it("reads starters and subs", () => {
    const out = toTeamSheets([good]);
    expect(out.announced).toEqual(["ARS"]);
    expect(out.players[100]).toBe("start");
    expect(out.players[200]).toBe("bench");
  });

  it("keeps the good matches when others are half-published or oddly shaped", () => {
    const odd = [
      null,
      "nonsense",
      { id: 11 },
      { id: 12, teams: null, teamLists: [{ teamId: 1, lineup: xi(300) }] },
      { id: 13, teams: [{}, { team: { id: 2 } }], teamLists: [{ teamId: 2, lineup: xi(400) }] },
      { id: 14, teams, teamLists: { not: "a list" } },
      { id: 15, teams, teamLists: [null, { teamId: 2, lineup: xi(500).slice(0, 4) }] },
      { id: 16, teams, teamLists: [{ teamId: 2, lineup: xi(600).map(() => ({ altIds: { opta: { odd: true } } })), substitutes: "x" }] },
    ];
    const out = toTeamSheets([...odd, good]);
    expect(out.announced).toEqual(["ARS"]);
    expect(out.players[100]).toBe("start");
    expect(out.players[500]).toBeUndefined();
  });
});

describe("trimPlayerSummary", () => {
  const { matches } = JSON.parse(trimPlayerSummary(JSON.stringify(elementSummary))) as PlayerSummary;

  it("keeps one row per match, oldest first", () => {
    expect(matches.length).toBe(elementSummary.history.length);
    expect(matches.map((m) => m.event)).toEqual([...matches.map((m) => m.event)].sort((a, b) => a - b));
  });

  it("turns FPL's fields into numbers", () => {
    const gw15 = matches.find((m) => m.event === 15)!;
    expect(gw15).toMatchObject({ detail: "BOU (H) 4-1", opponent: 3, points: 2, minutes: 90, saves: 2, goalsConceded: 1, xg: 0 });
  });

  it("copes with a player who hasn't played", () => {
    expect(JSON.parse(trimPlayerSummary(JSON.stringify({ fixtures: [], history: [] })))).toEqual({ matches: [] });
  });
});
