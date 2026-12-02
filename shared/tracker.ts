// Forfeit tracker: a made-up history of thousands of seasons, so we can say
// how often a manager on X points after gameweek N ended up in the forfeit
// places. Same idea as a relegation tracker that compares a club with 30 years
// of past seasons, except we only have one season of our own, so we replay
// this one many times instead. See docs/odds.md.
//
// It uses the same model as the season odds (managerLevels: form plus squad
// strength, with the same uncertainty), so the bands are drawn for each
// manager: a weak squad needs more points to be safe than a strong one.

import { managerLevels, mulberry32, normal } from "./odds";
import { scores } from "./results";
import type { LeagueDetails } from "./types";

export interface PointsHistory {
  /** How many made-up seasons were played. */
  runs: number;
  /** Last gameweek of the season. */
  stop: number;
  /** How many places at the bottom are forfeits (11th to 14th in a 14-team league). */
  forfeitPlaces: number;
  /** Made-up seasons where this manager had `pts` league points after gameweek `event`, and how many ended in a forfeit place. */
  at(entryId: number, event: number, pts: number): { seasons: number; forfeits: number };
  /** Per gameweek (index = event): the lowest points from which a forfeit was rare for this manager (under SAFE). */
  safeFrom(entryId: number): (number | null)[];
  /** Per gameweek (index = event): the highest points at which a forfeit was near certain for this manager (over DOOMED). */
  doomedAt(entryId: number): (number | null)[];
}

/** Below this share of forfeits, a points total counts as safe. */
export const SAFE = 0.1;
/** Above this share, it counts as a forfeit zone. */
export const DOOMED = 0.9;

export interface HistoryOptions {
  /** Each manager's squad strength (see squadStrength), keyed by entry_id. */
  strength?: Map<number, number>;
  runs?: number;
  seed?: number;
  forfeitPlaces?: number;
}

/**
 * Replays the whole season from gameweek 1, `runs` times, on our real fixture
 * list. Each run draws every manager's level around what the odds model
 * expects of them, then rolls every week's score around it.
 */
export function pointsHistory(details: LeagueDetails, opts: HistoryOptions = {}): PointsHistory {
  const runs = opts.runs ?? 6000;
  const rand = mulberry32(opts.seed ?? 2627);
  const { ids, idx, mean, unsure, sd } = managerLevels(details, opts.strength);
  const n = ids.length;
  const forfeitPlaces = opts.forfeitPlaces ?? 4;
  const toEntry = new Map(details.league_entries.map((e) => [e.id, e.entry_id]));
  const stop = details.league.stop_event || 38;

  // Fixtures by gameweek, as manager indexes.
  const weeks: [number, number][][] = Array.from({ length: stop + 1 }, () => []);
  for (const m of details.matches) {
    const a = idx.get(toEntry.get(m.league_entry_1)!);
    const b = idx.get(toEntry.get(m.league_entry_2)!);
    if (a === undefined || b === undefined || m.event < 1 || m.event > stop) continue;
    weeks[m.event].push([a, b]);
  }

  // Counts per manager, per gameweek, per points total.
  const maxPts = 3 * stop;
  const width = maxPts + 1;
  const slot = (i: number, e: number, p: number) => (i * (stop + 1) + e) * width + p;
  const seasons = new Int32Array(n * (stop + 1) * width);
  const forfeits = new Int32Array(n * (stop + 1) * width);
  const ptsByWeek = new Int16Array((stop + 1) * n);
  const pts = new Array(n);
  const pf = new Array(n);
  const tie = new Array(n);
  const level = new Array(n);
  const down = new Uint8Array(n);
  const order = ids.map((_, i) => i);
  const roll = (i: number) => Math.max(0, Math.round(level[i] + sd * normal(rand)));

  for (let r = 0; r < runs; r++) {
    for (let i = 0; i < n; i++) {
      pts[i] = 0;
      pf[i] = 0;
      tie[i] = rand();
      level[i] = mean[i] + unsure[i] * normal(rand);
    }
    for (let e = 1; e <= stop; e++) {
      for (const [a, b] of weeks[e]) {
        const sa = roll(a);
        const sb = roll(b);
        pts[a] += sa > sb ? 3 : sa === sb ? 1 : 0;
        pts[b] += sb > sa ? 3 : sa === sb ? 1 : 0;
        pf[a] += sa;
        pf[b] += sb;
      }
      for (let i = 0; i < n; i++) ptsByWeek[e * n + i] = pts[i];
    }
    order.sort((x, y) => pts[y] - pts[x] || pf[y] - pf[x] || tie[y] - tie[x]);
    down.fill(0);
    for (const i of order.slice(n - forfeitPlaces)) down[i] = 1;
    for (let i = 0; i < n; i++) {
      for (let e = 1; e <= stop; e++) {
        const k = slot(i, e, ptsByWeek[e * n + i]);
        seasons[k]++;
        forfeits[k] += down[i];
      }
    }
  }

  const at = (entryId: number, event: number, p: number) => {
    const i = idx.get(entryId);
    if (i === undefined || event < 1 || event > stop || p < 0 || p > maxPts) return { seasons: 0, forfeits: 0 };
    return { seasons: seasons[slot(i, event, p)], forfeits: forfeits[slot(i, event, p)] };
  };

  // Lines between the bands. Only totals seen often enough to trust count.
  const enough = Math.max(20, runs * 0.005);
  const lines = new Map<number, { safe: (number | null)[]; doomed: (number | null)[] }>();
  const linesFor = (entryId: number) => {
    const cached = lines.get(entryId);
    if (cached) return cached;
    const safe: (number | null)[] = [null];
    const doomed: (number | null)[] = [null];
    for (let e = 1; e <= stop; e++) {
      let s: number | null = null;
      for (let p = maxPts; p >= 0; p--) {
        const c = at(entryId, e, p);
        if (c.seasons < enough) continue;
        if (c.forfeits / c.seasons < SAFE) s = p;
        else break;
      }
      let d: number | null = null;
      for (let p = 0; p <= maxPts; p++) {
        const c = at(entryId, e, p);
        if (c.seasons < enough) continue;
        if (c.forfeits / c.seasons > DOOMED) d = p;
        else break;
      }
      safe.push(s);
      doomed.push(d);
    }
    const out = { safe: smooth(safe), doomed: smooth(doomed) };
    lines.set(entryId, out);
    return out;
  };

  return {
    runs,
    stop,
    forfeitPlaces,
    at,
    safeFrom: (id) => linesFor(id).safe,
    doomedAt: (id) => linesFor(id).doomed,
  };
}

/**
 * Evens out a band line: averages each week with its neighbours (each manager
 * only has a few thousand seasons, so single weeks are noisy), then never lets
 * it drop, since points only ever go up.
 */
function smooth(line: (number | null)[]): (number | null)[] {
  const out: (number | null)[] = line.map((v, e) => {
    if (v === null) return null;
    const near = [line[e - 1], v, line[e + 1]].filter((x): x is number => x !== null && x !== undefined);
    return Math.round(near.reduce((a, b) => a + b, 0) / near.length);
  });
  let high = -Infinity;
  return out.map((v) => {
    if (v === null) return null;
    high = Math.max(high, v);
    return high;
  });
}

/** A manager's league points after each finished gameweek, starting [0] = 0 before GW1. */
export function pointsByWeek(details: LeagueDetails, entryId: number): number[] {
  const out = [0];
  for (const s of scores(details).filter((s) => s.entryId === entryId)) {
    while (out.length < s.event) out.push(out.at(-1)!);
    out.push(out.at(-1)! + (s.result === "W" ? 3 : s.result === "D" ? 1 : 0));
  }
  return out;
}
