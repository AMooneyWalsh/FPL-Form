// Live win chance for a head-to-head: each side's points so far plus what the
// players still to play usually score, with a spread for how swingy FPL
// points are. A normal approximation is plenty for a "72%" on a card.

import { gamesOf, type LiveGameweek, type LiveSquad } from "./live";

/** Points a player usually scores in a full game. */
export type ExpectedPerGame = (element: number) => number;

/** Points a player has already banked just by playing (appearance points). */
const APPEARANCE = 2;

export interface Outlook {
  /** Points still expected from players yet to finish. */
  mean: number;
  /** Variance of those points. */
  variance: number;
  /** Counting players with some or all of a game left. */
  left: number;
}

/** How swingy one player's points are: roughly 2 to 5 points either way. */
function spread(mean: number): number {
  const sd = 1.5 + 0.4 * mean;
  return sd * sd;
}

/** What a squad can still add this gameweek. */
export function outlook(squad: LiveSquad, gw: LiveGameweek, expected: ExpectedPerGame): Outlook {
  let mean = 0;
  let variance = 0;
  let left = 0;
  for (const p of squad.players) {
    if (!p.counts) continue;
    if (p.status !== "to-play" && p.status !== "playing") continue;
    const per = Math.max(0, expected(p.element));
    let share = 0;
    for (const f of gamesOf(p.teamId, gw)) {
      if (f.finished || f.finishedProvisional) continue;
      if (!f.started) {
        share += 1;
      } else {
        // Already on the pitch: his appearance points are in, the rest is
        // spread over the minutes left.
        const rest = Math.max(0, 90 - f.minutes) / 90;
        share += rest * (Math.max(0, per - APPEARANCE) / Math.max(per, 1));
      }
    }
    if (share <= 0) continue;
    left += 1;
    mean += per * share;
    variance += spread(per) * share;
  }
  return { mean, variance, left };
}

export interface WinChance {
  home: number;
  draw: number;
  away: number;
}

/** Standard normal cumulative distribution (Abramowitz and Stegun 7.1.26). */
function phi(x: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/**
 * Chance each side wins (or it's a draw), from the live scores and what's
 * left. When nothing is left the answer is just the current result.
 */
export function winChance(home: LiveSquad, away: LiveSquad, gw: LiveGameweek, expected: ExpectedPerGame): WinChance {
  const h = outlook(home, gw, expected);
  const a = outlook(away, gw, expected);
  const lead = home.score + h.mean - (away.score + a.mean);
  const variance = h.variance + a.variance;
  if (variance <= 0.01) {
    const now = home.score - away.score;
    return { home: now > 0 ? 1 : 0, draw: now === 0 ? 1 : 0, away: now < 0 ? 1 : 0 };
  }
  const sd = Math.sqrt(variance);
  // Points are whole, so a draw is the final margin landing within half a point of 0.
  const homeWin = 1 - phi((0.5 - lead) / sd);
  const awayWin = phi((-0.5 - lead) / sd);
  return { home: homeWin, draw: Math.max(0, 1 - homeWin - awayWin), away: awayWin };
}

/** Whole percentages that add up to 100 (largest remainder). */
export function asPercents(c: WinChance): WinChance {
  const raw = [c.home, c.draw, c.away].map((x) => x * 100);
  const floors = raw.map(Math.floor);
  let spare = 100 - floors.reduce((s, x) => s + x, 0);
  const order = raw.map((x, i) => [x - floors[i], i] as const).sort((p, q) => q[0] - p[0]);
  for (const [, i] of order) {
    if (spare <= 0) break;
    floors[i] += 1;
    spare -= 1;
  }
  return { home: floors[0], draw: floors[1], away: floors[2] };
}
