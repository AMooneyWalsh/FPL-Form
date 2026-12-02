// Forfeit tracker: a made-up history of thousands of seasons in a league like
// ours, so we can say how often managers on X points after gameweek N ended
// up in the forfeit places. Same idea as a relegation tracker that compares a
// club with 30 years of past seasons, except we only have one season of our
// own, so we play the whole season many times instead. See docs/odds.md.

import { mulberry32, normal } from "./odds";
import { scores } from "./results";
import type { LeagueDetails } from "./types";

export interface PointsHistory {
  /** How many made-up seasons were played. */
  runs: number;
  /** Last gameweek of the season. */
  stop: number;
  /** How many places at the bottom are forfeits (11th to 14th in a 14-team league). */
  forfeitPlaces: number;
  /** Managers on `pts` league points after gameweek `event`, and how many of them ended in a forfeit place. */
  at(event: number, pts: number): { seasons: number; forfeits: number };
  /** Per gameweek (index = event): the lowest points from which a forfeit was rare (under SAFE). null if none. */
  safeFrom: (number | null)[];
  /** Per gameweek (index = event): the highest points at which a forfeit was near certain (over DOOMED). null if none. */
  doomedAt: (number | null)[];
}

/** Below this share of forfeits, a points total counts as safe. */
export const SAFE = 0.1;
/** Above this share, it counts as a forfeit zone. */
export const DOOMED = 0.9;

export interface HistoryOptions {
  runs?: number;
  seed?: number;
  forfeitPlaces?: number;
}

/**
 * Plays the whole season from gameweek 1, `runs` times, on our real fixture
 * list. Each run gives every manager a random level, spread like the real
 * league's, then rolls every week's score around it.
 */
export function pointsHistory(details: LeagueDetails, opts: HistoryOptions = {}): PointsHistory {
  const runs = opts.runs ?? 4000;
  const rand = mulberry32(opts.seed ?? 2627);
  const ids = details.league_entries.map((e) => e.entry_id);
  const n = ids.length;
  const forfeitPlaces = opts.forfeitPlaces ?? 4;
  const idx = new Map(ids.map((id, i) => [id, i]));
  const toEntry = new Map(details.league_entries.map((e) => [e.id, e.entry_id]));
  const stop = details.league.stop_event || 38;

  // Weekly scores and how much managers really differ, from the real season.
  const done = scores(details);
  const all = done.map((s) => s.score);
  const mean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 45;
  const sd = all.length > 2 ? Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / (all.length - 1)) : 15;
  const totals = new Array(n).fill(0);
  const played = new Array(n).fill(0);
  for (const s of done) {
    totals[idx.get(s.entryId)!] += s.score;
    played[idx.get(s.entryId)!]++;
  }
  const avgs = ids.map((_, i) => (played[i] ? totals[i] / played[i] : mean));
  const avgPlayed = Math.max(1, played.reduce((a, b) => a + b, 0) / n);
  const varAvgs = avgs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1);
  // Spread of averages, minus the part that's just luck of the weekly roll.
  // Never below 4 points a week: early on the real spread is hard to see.
  const spread = Math.max(4, Math.sqrt(Math.max(0, varAvgs - sd ** 2 / avgPlayed)));

  // Fixtures by gameweek, as manager indexes.
  const weeks: [number, number][][] = Array.from({ length: stop + 1 }, () => []);
  for (const m of details.matches) {
    const a = idx.get(toEntry.get(m.league_entry_1)!);
    const b = idx.get(toEntry.get(m.league_entry_2)!);
    if (a === undefined || b === undefined || m.event < 1 || m.event > stop) continue;
    weeks[m.event].push([a, b]);
  }

  const maxPts = 3 * stop;
  const width = maxPts + 1;
  const seasons = new Int32Array((stop + 1) * width);
  const forfeits = new Int32Array((stop + 1) * width);
  const ptsByWeek = new Int16Array((stop + 1) * n);
  const pts = new Array(n);
  const pf = new Array(n);
  const tie = new Array(n);
  const level = new Array(n);
  const order = ids.map((_, i) => i);
  const roll = (i: number) => Math.max(0, Math.round(level[i] + sd * normal(rand)));

  for (let r = 0; r < runs; r++) {
    for (let i = 0; i < n; i++) {
      pts[i] = 0;
      pf[i] = 0;
      tie[i] = rand();
      level[i] = mean + spread * normal(rand);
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
    const down = new Set(order.slice(n - forfeitPlaces));
    for (let e = 1; e <= stop; e++) {
      for (let i = 0; i < n; i++) {
        const k = e * width + ptsByWeek[e * n + i];
        seasons[k]++;
        if (down.has(i)) forfeits[k]++;
      }
    }
  }

  const at = (event: number, p: number) => {
    if (event < 1 || event > stop || p < 0 || p > maxPts) return { seasons: 0, forfeits: 0 };
    return { seasons: seasons[event * width + p], forfeits: forfeits[event * width + p] };
  };

  // Lines between the bands. Only totals seen often enough to trust count.
  const enough = Math.max(20, runs * n * 0.0005);
  const safeFrom: (number | null)[] = [null];
  const doomedAt: (number | null)[] = [null];
  for (let e = 1; e <= stop; e++) {
    let safe: number | null = null;
    for (let p = maxPts; p >= 0; p--) {
      const c = at(e, p);
      if (c.seasons < enough) continue;
      if (c.forfeits / c.seasons < SAFE) safe = p;
      else break;
    }
    let doomed: number | null = null;
    for (let p = 0; p <= maxPts; p++) {
      const c = at(e, p);
      if (c.seasons < enough) continue;
      if (c.forfeits / c.seasons > DOOMED) doomed = p;
      else break;
    }
    safeFrom.push(safe);
    doomedAt.push(doomed);
  }

  return { runs, stop, forfeitPlaces, at, safeFrom, doomedAt };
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
