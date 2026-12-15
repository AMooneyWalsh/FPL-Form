// Every Draft league, boiled down. The GitHub collector (scripts/world/)
// reads each league's public FPL data, keeps only numbers and ids (never a
// team or manager name), and works out league-wide stats from them. See
// docs/world.md.

// ---------------------------------------------------------------- raw shapes (only what we read)

export interface RawDetails {
  league: {
    id: number;
    scoring: string;
    trades: string;
    transaction_mode: string;
    start_event: number;
    stop_event: number;
    drafts?: { draft_completed: string | null }[];
  };
  league_entries: { id: number; entry_id: number | null }[];
  matches?: { event: number; finished: boolean; league_entry_1: number; league_entry_1_points: number; league_entry_2: number; league_entry_2_points: number }[];
  standings?: { league_entry: number; event_total?: number; total?: number }[];
}

export interface RawChoice {
  index: number;
  entry: number;
  element: number;
  was_auto: boolean;
}

export interface RawTrade {
  id: number;
  event: number;
  state: string;
  offered_entry: number;
  received_entry: number;
  tradeitem_set: { element_in: number; element_out: number }[];
}

export interface RawTransaction {
  event: number;
  kind: string;
  result: string;
  entry: number;
  element_in: number;
  element_out: number;
}

// ---------------------------------------------------------------- compact records

/** One active league. `w[event][i]` is entry `e[i]`'s points that week (null = unknown). */
export interface WorldLeague {
  id: number;
  /** h = head to head, c = classic, others as FPL sends them. */
  s: string;
  /** Trades allowed: FPL's "y", "n" or other codes. */
  t: string;
  start: number;
  /** Team entry ids, in league entry order. */
  e: number[];
  w: Record<string, (number | null)[]>;
  /** Head to head only: the league's 3 biggest wins, [margin, event, winner entry, loser entry]. */
  big?: [number, number, number, number][];
}

/** Draft picks in order: [element, index of the manager in `WorldLeague.e`, auto-picked 1/0]. */
export type WorldPicks = [number, number, number][];

/** [id, event, state, offering entry, receiving entry, [[to offerer, to receiver], ...]] */
export type WorldTrade = [number, number, string, number, number, [number, number][]];

/** [event, kind, result, entry, in, out] */
export type WorldMove = [number, string, string, number, number, number];

/** Active means the draft happened and at least two managers have teams. */
export function leagueFrom(d: RawDetails, prev: WorldLeague | null, current: { event: number; finished: boolean }): WorldLeague | null {
  const drafted = (d.league.drafts ?? []).some((x) => !!x.draft_completed);
  const teams = d.league_entries.filter((x) => x.entry_id);
  if (!drafted || teams.length < 2) return null;
  const e = teams.map((x) => x.entry_id as number);
  const slot = new Map(teams.map((x, i) => [x.id, i]));
  // Keep what we had, lined up with today's entry order.
  const w: WorldLeague["w"] = {};
  if (prev) {
    const prevSlot = new Map(prev.e.map((id, i) => [id, i]));
    for (const [ev, pts] of Object.entries(prev.w)) w[ev] = e.map((id) => (prevSlot.has(id) ? pts[prevSlot.get(id)!] ?? null : null));
  }
  const set = (ev: number, leagueEntry: number, pts: number) => {
    const i = slot.get(leagueEntry);
    if (i === undefined) return;
    (w[ev] ??= e.map(() => null))[i] = pts;
  };
  for (const m of d.matches ?? []) {
    if (!m.finished) continue;
    set(m.event, m.league_entry_1, m.league_entry_1_points);
    set(m.event, m.league_entry_2, m.league_entry_2_points);
  }
  // Classic leagues only show this week's points, so they're collected week by week.
  if (!(d.matches ?? []).length && current.finished && current.event >= d.league.start_event) {
    for (const s of d.standings ?? []) if (typeof s.event_total === "number") set(current.event, s.league_entry, s.event_total);
  }
  const big = marginsFrom(d)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 3)
    .map(([m, ev, , win, lose]) => [m, ev, win, lose] as [number, number, number, number]);
  return { id: d.league.id, s: d.league.scoring, t: d.league.trades, start: d.league.start_event, e, w, ...(big.length ? { big } : {}) };
}

export function picksFrom(choices: RawChoice[], league: WorldLeague): WorldPicks {
  const at = new Map(league.e.map((id, i) => [id, i]));
  return [...choices].sort((a, b) => a.index - b.index).map((c) => [c.element, at.get(c.entry) ?? -1, c.was_auto ? 1 : 0]);
}

export const tradesFrom = (trades: RawTrade[]): WorldTrade[] =>
  trades.map((t) => [t.id, t.event, t.state, t.offered_entry, t.received_entry, t.tradeitem_set.map((i) => [i.element_in, i.element_out] as [number, number])]);

export const movesFrom = (moves: RawTransaction[]): WorldMove[] => moves.map((m) => [m.event, m.kind, m.result, m.entry, m.element_in, m.element_out]);

/** Fills in a classic league's earlier weeks from one manager's history. */
export function addHistory(league: WorldLeague, entry: number, history: { event: number; points: number }[]): void {
  const i = league.e.indexOf(entry);
  if (i < 0) return;
  for (const h of history) {
    if (h.event < league.start) continue;
    (league.w[h.event] ??= league.e.map(() => null))[i] = h.points;
  }
}

/** Weeks a league should have points for, up to the last finished gameweek. */
export function missingWeeks(league: WorldLeague, lastFinished: number): number[] {
  const out: number[] = [];
  for (let ev = league.start; ev <= lastFinished; ev++) if (!league.w[ev] || league.w[ev].some((p) => p === null)) out.push(ev);
  return out;
}

// ---------------------------------------------------------------- stats

/** Exact counts of every whole-number value: what share of managers scored below 58, and so on. */
export type Histogram = Record<string, number>;

/** 101 values: the 0th, 1st, ... 100th percentile. */
export type Quantiles = number[];

export function quantiles(values: number[]): Quantiles {
  if (values.length === 0) return [];
  const v = [...values].sort((a, b) => a - b);
  return Array.from({ length: 101 }, (_, q) => {
    const pos = (q / 100) * (v.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return Math.round((v[lo] + (v[hi] - v[lo]) * (pos - lo)) * 100) / 100;
  });
}

/** Share of the histogram strictly below a value, and level with it. */
export function beats(h: Histogram, value: number): { below: number; level: number; total: number } {
  let below = 0;
  let level = 0;
  let total = 0;
  for (const [k, n] of Object.entries(h)) {
    total += n;
    if (Number(k) < value) below += n;
    else if (Number(k) === value) level += n;
  }
  return { below, level, total };
}

export interface WorldStats {
  updated: string;
  /** Last finished gameweek the numbers cover. */
  event: number;
  counts: { leagues: number; managers: number; byScoring: Record<string, number>; bySize: Record<string, number>; checkedIds: number; inactive: number };
  /** Every manager's points, per gameweek. */
  scores: Record<string, Histogram>;
  /** Season totals, for managers with every week known. */
  season: Histogram;
  /** Per player: [leagues that drafted him, average overall pick, average round, median overall pick]. */
  adp: Record<string, [number, number, number, number]>;
  /** Per player: [times traded, recent trades: [event, he went with..., for...]]. */
  market: Record<string, [number, [number, number[], number[]][]]>;
  /** Per gameweek: players most picked up and most dropped (waivers and free agents). */
  hot: Record<string, { in: [number, number][]; out: [number, number][] }>;
  /** League profiles as percentiles: trades per manager, pick-ups per manager, average weekly score. */
  profiles: { tradesPerManager: Quantiles; movesPerManager: Quantiles; averageScore: Quantiles; spread: Quantiles };
  records: {
    weeks: [number, number, number, number][];
    margins: [number, number, number, number, number][];
    seasons: [number, number, number][];
  };
}

const TOP = 25;

function pushTop<T>(list: T[], item: T, key: (x: T) => number, n = TOP) {
  list.push(item);
  if (list.length > n * 4) {
    list.sort((a, b) => key(b) - key(a));
    list.length = n;
  }
}

function finishTop<T>(list: T[], key: (x: T) => number, n = TOP): T[] {
  return [...list].sort((a, b) => key(b) - key(a)).slice(0, n);
}

export interface WorldInput {
  leagues: WorldLeague[];
  picks: Map<number, WorldPicks>;
  trades: Map<number, WorldTrade[]>;
  moves: Map<number, WorldMove[]>;
  lastFinished: number;
  checkedIds: number;
  inactive: number;
}

export function worldStats(x: WorldInput, now = new Date()): WorldStats {
  const scores: Record<string, Histogram> = {};
  const season: Histogram = {};
  const byScoring: Record<string, number> = {};
  const bySize: Record<string, number> = {};
  let managers = 0;
  const weeks: [number, number, number, number][] = [];
  const seasons: [number, number, number][] = [];
  const tpm: number[] = [];
  const mpm: number[] = [];
  const avg: number[] = [];
  const spread: number[] = [];
  const margins: [number, number, number, number, number][] = [];

  for (const l of x.leagues) {
    for (const [m, ev, win, lose] of l.big ?? []) pushTop(margins, [m, ev, l.id, win, lose], (r) => r[0]);
    managers += l.e.length;
    byScoring[l.s] = (byScoring[l.s] ?? 0) + 1;
    bySize[l.e.length] = (bySize[l.e.length] ?? 0) + 1;
    const totals = l.e.map(() => 0);
    const complete = l.e.map(() => true);
    let sum = 0;
    let n = 0;
    for (let ev = l.start; ev <= x.lastFinished; ev++) {
      const pts = l.w[ev];
      l.e.forEach((entry, i) => {
        const p = pts?.[i];
        if (p === null || p === undefined) {
          complete[i] = false;
          return;
        }
        totals[i] += p;
        sum += p;
        n += 1;
        const h = (scores[ev] ??= {});
        h[p] = (h[p] ?? 0) + 1;
        pushTop(weeks, [p, ev, l.id, entry], (w) => w[0]);
      });
    }
    l.e.forEach((entry, i) => {
      if (!complete[i] || x.lastFinished < l.start) return;
      season[totals[i]] = (season[totals[i]] ?? 0) + 1;
      pushTop(seasons, [totals[i], l.id, entry], (s) => s[0]);
    });
    if (n > 0) avg.push(sum / n);
    const done = totals.filter((_, i) => complete[i]);
    if (done.length >= 2) spread.push(Math.max(...done) - Math.min(...done));
    const trades = (x.trades.get(l.id) ?? []).filter((t) => t[2] === "p").length;
    tpm.push(trades / l.e.length);
    const moves = (x.moves.get(l.id) ?? []).filter((m) => m[2] === "a").length;
    mpm.push(moves / l.e.length);
  }

  // Average draft position.
  const draftSum = new Map<number, { n: number; pick: number; round: number; all: number[] }>();
  const sizeOf = new Map(x.leagues.map((l) => [l.id, l.e.length]));
  for (const [id, picks] of x.picks) {
    const size = sizeOf.get(id) ?? 0;
    if (!size) continue;
    picks.forEach(([el], i) => {
      const s = draftSum.get(el) ?? { n: 0, pick: 0, round: 0, all: [] };
      s.n += 1;
      s.pick += i + 1;
      s.round += Math.floor(i / size) + 1;
      s.all.push(i + 1);
      draftSum.set(el, s);
    });
  }
  const adp: WorldStats["adp"] = {};
  for (const [el, s] of draftSum) {
    const sorted = s.all.sort((a, b) => a - b);
    adp[el] = [s.n, round1(s.pick / s.n), round1(s.round / s.n), sorted[Math.floor(sorted.length / 2)]];
  }

  // The trade market: every accepted trade, from each player's side.
  const market = new Map<number, { n: number; recent: [number, number[], number[]][] }>();
  for (const list of x.trades.values()) {
    for (const [, event, state, , , items] of list) {
      if (state !== "p") continue;
      const toOfferer = items.map((i) => i[0]);
      const toReceiver = items.map((i) => i[1]);
      const add = (el: number, sameSide: number[], other: number[]) => {
        const m = market.get(el) ?? { n: 0, recent: [] };
        m.n += 1;
        m.recent.push([event, sameSide.filter((x) => x !== el), other]);
        if (m.recent.length > 80) m.recent = m.recent.sort((a, b) => b[0] - a[0]).slice(0, 40);
        market.set(el, m);
      };
      for (const el of toOfferer) add(el, toOfferer, toReceiver);
      for (const el of toReceiver) add(el, toReceiver, toOfferer);
    }
  }
  const marketOut: WorldStats["market"] = {};
  for (const [el, m] of market) marketOut[el] = [m.n, m.recent.sort((a, b) => b[0] - a[0]).slice(0, 20)];

  // Hot players: accepted pick-ups and drops per gameweek.
  const ins = new Map<number, Map<number, number>>();
  const outs = new Map<number, Map<number, number>>();
  const bump = (m: Map<number, Map<number, number>>, ev: number, el: number) => {
    const inner = m.get(ev) ?? new Map<number, number>();
    inner.set(el, (inner.get(el) ?? 0) + 1);
    m.set(ev, inner);
  };
  for (const list of x.moves.values()) {
    for (const [ev, , result, , elIn, elOut] of list) {
      if (result !== "a") continue;
      bump(ins, ev, elIn);
      bump(outs, ev, elOut);
    }
  }
  const top = (m: Map<number, number> | undefined): [number, number][] => [...(m ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 30);
  const hot: WorldStats["hot"] = {};
  for (const ev of new Set([...ins.keys(), ...outs.keys()])) hot[ev] = { in: top(ins.get(ev)), out: top(outs.get(ev)) };

  return {
    updated: now.toISOString(),
    event: x.lastFinished,
    counts: { leagues: x.leagues.length, managers, byScoring, bySize, checkedIds: x.checkedIds, inactive: x.inactive },
    scores,
    season,
    adp,
    market: marketOut,
    hot,
    profiles: { tradesPerManager: quantiles(tpm), movesPerManager: quantiles(mpm), averageScore: quantiles(avg), spread: quantiles(spread) },
    records: {
      weeks: finishTop(weeks, (w) => w[0]),
      margins: finishTop(margins, (m) => m[0]),
      seasons: finishTop(seasons, (s) => s[0]),
    },
  };
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

/** Biggest head-to-head wins in one league: [margin, event, league, winner entry, loser entry]. */
export function marginsFrom(d: RawDetails): [number, number, number, number, number][] {
  const entry = new Map(d.league_entries.map((x) => [x.id, x.entry_id ?? 0]));
  const out: [number, number, number, number, number][] = [];
  for (const m of d.matches ?? []) {
    if (!m.finished) continue;
    const diff = m.league_entry_1_points - m.league_entry_2_points;
    if (diff === 0) continue;
    const [w, l] = diff > 0 ? [m.league_entry_1, m.league_entry_2] : [m.league_entry_2, m.league_entry_1];
    out.push([Math.abs(diff), m.event, d.league.id, entry.get(w) ?? 0, entry.get(l) ?? 0]);
  }
  return out;
}
