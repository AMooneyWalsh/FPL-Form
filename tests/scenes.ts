import { has, saved, type Answers, type Body, type Scene } from "./harness";

/**
 * Made-up moments of a season, built by changing the saved data: the ones
 * nobody can wait around for, and the ones FPL only rarely throws up.
 */

/** The league as if gameweek `gw` were the current one, `done` if it's finished. */
function at(gw: number, done: boolean): Answers {
  const game = saved("game");
  Object.assign(game.data, { current_event: gw, current_event_finished: done, next_event: gw < 38 ? gw + 1 : null });
  const league = saved("league");
  const matches = league.data.matches;
  for (const m of matches) {
    const over = m.event < gw || (m.event === gw && done);
    if (over && !m.finished) {
      const like = matches[(m.event * 7 + m.league_entry_1) % 120];
      m.league_entry_1_points = like.league_entry_1_points;
      m.league_entry_2_points = like.league_entry_2_points;
    }
    if (!over) m.league_entry_1_points = m.league_entry_2_points = 0;
    m.finished = over;
    m.started = m.event <= gw;
  }
  const trades = saved("trades");
  trades.data.trades = trades.data.trades.filter((t: Body) => t.event <= gw + 1);
  const transactions = saved("transactions");
  transactions.data.transactions = transactions.data.transactions.filter((t: Body) => t.event <= gw);
  return { game, league, trades, transactions };
}

/** Gameweeks past 19 borrow an earlier one's numbers. */
function later(name: string): Body | undefined {
  const m = /^(gw|live|points)_(\d+)$/.exec(name);
  if (!m || Number(m[2]) <= 18) return undefined;
  const like = `${m[1]}_${((Number(m[2]) - 1) % 18) + 1}`;
  if (!has(like)) return undefined;
  const body = saved(like);
  body.data.event = Number(m[2]);
  return body;
}

/** A live gameweek with nothing kicked off. */
function before(name: string, picks: boolean): Body {
  const g = saved(name);
  g.data.elements = {};
  for (const f of g.data.fixtures)
    Object.assign(f, { started: false, finished: false, finishedProvisional: false, minutes: 0, scoreH: null, scoreA: null, bps: [], events: {}, bonusInPoints: false, bonusConfirmed: false });
  if (!picks) g.data.picks = {};
  return g;
}

/**
 * Saturday, 20 to 4: some matches finished, some on, some to come. Players'
 * numbers are their real ones from gameweek 18, so every kind of player turns
 * up: on the pitch, on the bench, came on, finished, blanked, still to play.
 */
function saturday(): Scene {
  const live = saved("live_19");
  const last = saved("live_18").data.elements;
  const info = new Map<number, Body>(saved("players").data.players.map((p: Body) => [p.id, p]));
  const g = live.data;
  const teams = { done: new Set<number>(), on: new Set<number>() };
  g.fixtures.forEach((f: Body, i: number) => {
    if (i === 0) Object.assign(f, { finished: true, bonusConfirmed: true });
    if (i === 1) Object.assign(f, { started: true, finishedProvisional: true, minutes: 90, scoreH: 1, scoreA: 1 });
    if (i >= 2 && i <= 6) Object.assign(f, { started: true, minutes: 38, scoreH: i % 3, scoreA: i % 2 });
    const into = f.finishedProvisional ? teams.done : f.started ? teams.on : null;
    into?.add(f.teamH).add(f.teamA);
  });
  for (const [id, e] of Object.entries<Body>(last)) {
    const team = info.get(Number(id))?.teamId;
    if (g.elements[id]) continue;
    if (teams.done.has(team)) g.elements[id] = e;
    if (teams.on.has(team) && e.starts) g.elements[id] = { ...e, minutes: 38, stats: { ...e.stats, minutes: 38 }, points: Math.max(1, e.points - 1) };
  }
  return { answers: { live_19: g && live }, now: "2027-01-02T15:40:00Z" };
}

export const SCENES: Record<string, Scene> = {
  "Before the draft": (() => {
    const a = at(0, false);
    a.trades.data.trades = [];
    a.transactions.data.transactions = [];
    a.draft = saved("draft");
    a.draft.data.choices = [];
    a.ownership = saved("ownership");
    for (const e of a.ownership.data.element_status) e.owner = null;
    return { answers: a, now: "2026-08-10T12:00:00Z" };
  })(),
  "Before gameweek 1": (() => {
    const a = at(0, false);
    a.trades.data.trades = [];
    a.transactions.data.transactions = [];
    a.players = saved("players");
    for (const p of a.players.data.players) Object.assign(p, { totalPoints: 0, form: 0, pointsPerGame: 0, minutes: 0, starts: 0, xg: 0, xa: 0 });
    a.live_1 = before("live_19", false);
    return { answers: a, now: "2026-08-18T12:00:00Z" };
  })(),
  "During gameweek 1": (() => {
    const a = at(1, false);
    a.live_1 = saved("live_19");
    a.live_1.data.event = 1;
    return { answers: a, now: "2026-08-22T15:00:00Z" };
  })(),
  "After gameweek 1": { answers: at(1, true), now: "2026-08-25T12:00:00Z" },
  "Between gameweeks": { answers: { ...at(18, true), live_19: before("live_19", false) }, now: "2026-12-31T12:00:00Z" },
  "Deadline gone, nothing kicked off": { answers: { live_19: before("live_19", true) }, now: "2027-01-01T18:45:00Z" },
  "Saturday afternoon": saturday(),
  "All over, not confirmed yet": (() => {
    const live = saved("live_18");
    live.data.event = 19;
    live.data.picks = saved("live_19").data.picks;
    for (const f of live.data.fixtures) Object.assign(f, { finished: false, finishedProvisional: true, bonusConfirmed: false });
    return { answers: { live_19: live }, now: "2027-01-04T09:00:00Z" };
  })(),
  "Season over": (() => {
    const a = at(38, true);
    a.players = saved("players");
    a.players.data.deadlines = [];
    a.players.data.fixtures = [];
    a.fdr = { ...saved("fdr"), data: { fixtures: [] } };
    return { answers: a, fallback: later, now: "2027-05-31T12:00:00Z" };
  })(),
  "Blank, double and postponed matches": (() => {
    const live = saved("live_19");
    const f = live.data.fixtures;
    f[3].kickoff = null;
    f.splice(4, 1);
    f.push({ ...f[5], id: 999, teamH: f[5].teamA, teamA: f[5].teamH, kickoff: "2027-01-04T20:00:00Z" });
    return { answers: { live_19: live } };
  })(),
  "Nobody plays next week": (() => {
    const next = saved("live_20");
    next.data.fixtures = [];
    return { answers: { live_20: next } };
  })(),
  "One line-up missing": (() => {
    const live = saved("live_19");
    delete live.data.picks[1412];
    return { answers: { live_19: live } };
  })(),
  "No trades or signings all season": (() => {
    const trades = saved("trades");
    trades.data.trades = [];
    const transactions = saved("transactions");
    transactions.data.transactions = [];
    return { answers: { trades, transactions } };
  })(),
  "A player FPL added today": (() => {
    const ownership = saved("ownership");
    ownership.data.element_status.push({ element: 9999, owner: 1412, status: "o", in_accepted_trade: false });
    const live = saved("live_19");
    live.data.picks[1412].picks[3].element = 9999;
    return { answers: { ownership, live_19: live } };
  })(),
  "Awkward names": (() => {
    const league = saved("league");
    const e = league.data.league_entries;
    e[0].entry_name = "The Extraordinarily Long Team Name That Somebody Will Definitely Choose FC United";
    e[1].player_first_name = "Maximiliano-Alexandros";
    e[1].player_last_name = "Featherstonehaugh-Cholmondeley";
    e[2].entry_name = "<script>alert(1)</script><b>x";
    e[3].entry_name = "👨‍👩‍👧‍👦🏴󠁧󠁢󠁥󠁮󠁧󠁿🔥🔥";
    e[4].entry_name = "فريق الأحلام";
    e[6].entry_name = "";
    return { answers: { league } };
  })(),
};
