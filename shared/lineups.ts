// Lineup efficiency: each week, what a manager scored against the best XI
// they could have fielded from the same 15 (hindsight, legal formations only).

import type { Gameweek } from "./gameweek";
import type { Player, SquadRules } from "./types";

type Position = Player["position"];
const POSITIONS: Position[] = ["GKP", "DEF", "MID", "FWD"];

export interface BestXi {
  /** Points of the best legal XI. */
  points: number;
  /** The players in it. */
  xi: number[];
}

/**
 * The highest scoring legal XI from a squad: tries every formation the rules
 * allow and takes the top scorers in each position.
 */
export function bestXi(squad: number[], pointsOf: (el: number) => number, positionOf: (el: number) => Position | undefined, rules: SquadRules): BestXi {
  const byPos: Record<Position, number[]> = { GKP: [], DEF: [], MID: [], FWD: [] };
  for (const el of squad) {
    const pos = positionOf(el);
    if (pos) byPos[pos].push(el);
  }
  for (const pos of POSITIONS) byPos[pos].sort((a, b) => pointsOf(b) - pointsOf(a));

  let best: BestXi = { points: -Infinity, xi: [] };
  const counts: Record<Position, number> = { GKP: 0, DEF: 0, MID: 0, FWD: 0 };
  const walk = (i: number, left: number) => {
    if (i === POSITIONS.length) {
      if (left !== 0) return;
      const xi = POSITIONS.flatMap((p) => byPos[p].slice(0, counts[p]));
      const points = xi.reduce((s, el) => s + pointsOf(el), 0);
      if (points > best.points) best = { points, xi };
      return;
    }
    const pos = POSITIONS[i];
    const hi = Math.min(rules.maxPlay[pos], byPos[pos].length, left);
    for (let n = rules.minPlay[pos]; n <= hi; n++) {
      counts[pos] = n;
      walk(i + 1, left - n);
    }
  };
  walk(0, rules.play);
  // A squad short of players (shouldn't happen) still gets a sensible answer.
  if (best.points === -Infinity) {
    const xi = [...squad].sort((a, b) => pointsOf(b) - pointsOf(a)).slice(0, rules.play);
    best = { points: xi.reduce((s, el) => s + pointsOf(el), 0), xi };
  }
  return best;
}

export interface LineupWeek {
  event: number;
  entryId: number;
  /** What the XI that counted scored (after auto-subs). */
  scored: number;
  /** The best XI from the same 15. */
  best: number;
  /** best - scored. */
  missed: number;
  /** Bench players who'd have been in the best XI, with their points. */
  shouldHavePlayed: { element: number; points: number }[];
  /** Starters who'd have been benched in the best XI, with their points. */
  shouldHaveBenched: { element: number; points: number }[];
}

export interface LineupRow {
  entryId: number;
  scored: number;
  best: number;
  missed: number;
  /** scored / best, 0 to 1. */
  efficiency: number;
  /** Weeks with nothing left on the bench. */
  perfect: number;
  weeks: number;
  /** The week they left most behind. */
  worst: LineupWeek | null;
}

export function lineupWeeks(gameweeks: Gameweek[], positionOf: (el: number) => Position | undefined, rules: SquadRules): LineupWeek[] {
  const out: LineupWeek[] = [];
  for (const gw of gameweeks) {
    const pointsOf = (el: number) => gw.points[el] ?? 0;
    for (const [id, squad] of Object.entries(gw.squads)) {
      const all = [...squad.played, ...squad.bench];
      if (all.length === 0) continue;
      const scored = squad.played.reduce((s, el) => s + pointsOf(el), 0);
      const best = bestXi(all, pointsOf, positionOf, rules);
      // Rounding can't happen (points are whole), but a weird squad could make
      // the "best" lower than what counted; never report negative misses.
      const bestPoints = Math.max(best.points, scored);
      const inBest = new Set(best.xi);
      const played = new Set(squad.played);
      out.push({
        event: gw.event,
        entryId: Number(id),
        scored,
        best: bestPoints,
        missed: bestPoints - scored,
        shouldHavePlayed:
          bestPoints > scored
            ? squad.bench.filter((el) => inBest.has(el)).map((element) => ({ element, points: pointsOf(element) }))
            : [],
        shouldHaveBenched:
          bestPoints > scored
            ? squad.played.filter((el) => !inBest.has(el) && played.has(el)).map((element) => ({ element, points: pointsOf(element) }))
            : [],
      });
    }
  }
  return out;
}

/** Season table, most efficient first. */
export function lineupTable(weeks: LineupWeek[]): LineupRow[] {
  const rows = new Map<number, LineupRow>();
  for (const w of weeks) {
    let r = rows.get(w.entryId);
    if (!r) rows.set(w.entryId, (r = { entryId: w.entryId, scored: 0, best: 0, missed: 0, efficiency: 1, perfect: 0, weeks: 0, worst: null }));
    r.scored += w.scored;
    r.best += w.best;
    r.missed += w.missed;
    r.weeks += 1;
    if (w.missed === 0) r.perfect += 1;
    if (!r.worst || w.missed > r.worst.missed) r.worst = w;
  }
  for (const r of rows.values()) r.efficiency = r.best > 0 ? r.scored / r.best : 1;
  return [...rows.values()].sort((a, b) => b.efficiency - a.efficiency || a.missed - b.missed);
}

/** The biggest single-week misses across the league, worst first. */
export function benchBlunders(weeks: LineupWeek[], n = 10): LineupWeek[] {
  return weeks
    .filter((w) => w.missed > 0)
    .sort((a, b) => b.missed - a.missed || b.event - a.event)
    .slice(0, n);
}
