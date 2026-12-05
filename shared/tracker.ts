// Season tracker: a made-up history of thousands of seasons, so we can say
// how often a manager on X points after gameweek N ended up with a prize or a
// forfeit. Same idea as a relegation tracker that compares a club with 30 years
// of past seasons, except we only have one season of our own, so we replay
// this one many times instead. See docs/odds.md.
//
// It uses the same model as the season odds (managerLevels: form plus squad
// strength, with the same uncertainty), so the bands are drawn for each
// manager: a weak squad needs more points to stay clear than a strong one.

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
  /** How many places at the top win a prize. */
  prizePlaces: number;
  /** Made-up seasons where this manager had `pts` league points after gameweek `event`, and how many ended with a forfeit or a prize. */
  at(entryId: number, event: number, pts: number): { seasons: number; forfeits: number; prizes: number };
  /** The same, for every manager's made-up seasons together. */
  atLeague(event: number, pts: number): { seasons: number; forfeits: number; prizes: number };
  /** Fewest seasons on one total before we trust its share. */
  enough: number;
  /** The lines between the bands for one manager, per gameweek (index = event). */
  lines(entryId: number): BandLines;
}

/**
 * Where each band starts, in league points, per gameweek. null = the band
 * doesn't exist that week (e.g. no total is a near-certain prize in October).
 */
export interface BandLines {
  /** Highest total where a forfeit was near certain (over LIKELY). */
  forfeitUpTo: (number | null)[];
  /** Lowest total from which a forfeit was unlikely (under UNLIKELY), all the way up. */
  clearFrom: (number | null)[];
  /** Lowest total from which a prize was a real chance (at least UNLIKELY), all the way up. */
  raceFrom: (number | null)[];
  /** Lowest total from which a prize was near certain (over LIKELY). */
  prizeFrom: (number | null)[];
}

/** Under 1 in 10 counts as unlikely: clear of the forfeits, or out of the prize race. */
export const UNLIKELY = 0.1;
/** Over 9 in 10 counts as near certain: the forfeit zone, or the prize places. */
export const LIKELY = 0.9;

export interface HistoryOptions {
  /** Each manager's squad strength (see squadStrength), keyed by entry_id. */
  strength?: Map<number, number>;
  runs?: number;
  seed?: number;
  forfeitPlaces?: number;
  prizePlaces?: number;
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
  const prizePlaces = opts.prizePlaces ?? 3;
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
  const prizes = new Int32Array(n * (stop + 1) * width);
  const ptsByWeek = new Int16Array((stop + 1) * n);
  const pts = new Array(n);
  const pf = new Array(n);
  const tie = new Array(n);
  const level = new Array(n);
  const down = new Uint8Array(n);
  const up = new Uint8Array(n);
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
    up.fill(0);
    for (const i of order.slice(n - forfeitPlaces)) down[i] = 1;
    for (const i of order.slice(0, prizePlaces)) up[i] = 1;
    for (let i = 0; i < n; i++) {
      for (let e = 1; e <= stop; e++) {
        const k = slot(i, e, ptsByWeek[e * n + i]);
        seasons[k]++;
        forfeits[k] += down[i];
        prizes[k] += up[i];
      }
    }
  }

  const at = (entryId: number, event: number, p: number) => {
    const i = idx.get(entryId);
    if (i === undefined || event < 1 || event > stop || p < 0 || p > maxPts) return { seasons: 0, forfeits: 0, prizes: 0 };
    const k = slot(i, event, p);
    return { seasons: seasons[k], forfeits: forfeits[k], prizes: prizes[k] };
  };

  // Only totals seen often enough to trust count.
  const enough = Math.max(20, runs * 0.005);
  type Count = { seasons: number; forfeits: number; prizes: number };
  /**
   * Walks the totals from one end and returns the last one where `ok` still
   * held without a break: the edge of a band that runs from that end. So
   * "30+" means every total from 30 up passed, not just 30.
   */
  // Every manager's seasons together, for totals one manager rarely reaches
  // (a strong side almost never sits on 10 points in March).
  const league = (e: number, p: number): Count => {
    const c = { seasons: 0, forfeits: 0, prizes: 0 };
    for (const m of ids) {
      const x = at(m, e, p);
      c.seasons += x.seasons;
      c.forfeits += x.forfeits;
      c.prizes += x.prizes;
    }
    return c;
  };
  const edge = (entryId: number, e: number, fromTop: boolean, ok: (c: Count) => boolean): number | null => {
    let found: number | null = null;
    for (let k = 0; k <= maxPts; k++) {
      const p = fromTop ? maxPts - k : k;
      const own = at(entryId, e, p);
      const c = own.seasons >= enough ? own : league(e, p);
      if (c.seasons < enough) continue;
      if (!ok(c)) break;
      found = p;
    }
    return found;
  };
  const cache = new Map<number, BandLines>();
  const lines = (entryId: number): BandLines => {
    const hit = cache.get(entryId);
    if (hit) return hit;
    const forfeitUpTo: (number | null)[] = [null];
    const clearFrom: (number | null)[] = [null];
    const raceFrom: (number | null)[] = [null];
    const prizeFrom: (number | null)[] = [null];
    for (let e = 1; e <= stop; e++) {
      forfeitUpTo.push(edge(entryId, e, false, (c) => c.forfeits / c.seasons > LIKELY));
      clearFrom.push(edge(entryId, e, true, (c) => c.forfeits / c.seasons < UNLIKELY));
      // The race starts one above the highest total with almost no chance of a
      // prize. No such total: even the lowest still has a real chance.
      const out = edge(entryId, e, false, (c) => c.prizes / c.seasons < UNLIKELY);
      raceFrom.push(out === null ? 0 : out + 1);
      prizeFrom.push(edge(entryId, e, true, (c) => c.prizes / c.seasons > LIKELY));
    }
    // Before a top band shows up, start it just above the most points anyone
    // could have (3 a week), like a relegation chart's "safe" line from game 1.
    for (const line of [clearFrom, prizeFrom]) {
      const first = line.findIndex((v, e) => e > 0 && v !== null);
      for (let e = 1; e < (first < 0 ? stop + 1 : first); e++) line[e] = 3 * e + 1;
    }
    const out = {
      forfeitUpTo: smooth(forfeitUpTo),
      clearFrom: smooth(clearFrom),
      raceFrom: smooth(raceFrom),
      prizeFrom: smooth(prizeFrom),
    };
    cache.set(entryId, out);
    return out;
  };

  return { runs, stop, forfeitPlaces, prizePlaces, at, atLeague: league, enough, lines };
}

/**
 * Evens out a band line: fills gaps, averages each week with its neighbours
 * (each manager only has a few thousand seasons, so single weeks are noisy),
 * then never lets it drop, since points only ever go up.
 */
function smooth(raw: (number | null)[]): (number | null)[] {
  // Fill gaps between known weeks (a total too rare to judge that week).
  const known = raw.map((v, e) => (v === null ? -1 : e)).filter((e) => e >= 0);
  const line = raw.map((v, e) => {
    if (v !== null || !known.length || e < known[0] || e > known.at(-1)!) return v;
    const a = known.filter((k) => k < e).at(-1)!;
    const b = known.find((k) => k > e)!;
    return raw[a]! + ((raw[b]! - raw[a]!) * (e - a)) / (b - a);
  });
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
