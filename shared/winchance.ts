// Live win chance for a head-to-head: each side's points so far plus what the
// players still to play usually score, with a spread for how swingy FPL
// points are. Players in the same real match move together (a clean sheet
// lifts every defender at once), so the spread allows for that. A normal
// approximation is plenty for a "72%" on a card.

import { gamesOf, type LiveFixture, type LiveGameweek, type LivePlayer } from "./live";

/** Points a player usually scores in a full game. */
export type ExpectedPerGame = (element: number) => number;

/** The parts of a squad the win chance needs, so a squad that's only predicted works too. */
export interface ChanceSquad {
  score: number;
  players: Pick<LivePlayer, "element" | "teamId" | "position" | "counts" | "status">[];
}

/** Points a player has already banked just by playing (appearance points). */
const APPEARANCE = 2;

/**
 * How much two players' points move together when they're in the same real
 * match. Measured on 2026/27 GW1-15 (everyone who played 60+ minutes): two
 * defenders or keepers from the same club 0.61, other teammates 0.20, a
 * defender against the other side's attacker -0.22, anyone else on opposite
 * sides -0.07.
 */
export const LINK = {
  sameDefence: 0.6,
  sameClub: 0.2,
  defenceVsAttack: -0.22,
  opponents: -0.07,
};

/**
 * How swingy one player's points are (standard deviation for a full game).
 * Fits 2026/27 GW1-15: about 2.4 points for a 2-pointer, 4.6 for a 6-pointer.
 */
function spread(mean: number): number {
  const sd = 1 + 0.55 * mean;
  return sd * sd;
}

/**
 * How far to trust expected points when turning them into a chance. Real gaps
 * between teams come out at about 55% of the predicted ones: on 2026/27
 * GW6-18, sides given 92% won 70% of the time. So each player is pulled
 * towards a typical 3.5 points. Working per player keeps the full credit for
 * having more players left.
 */
const TRUST = 0.55;
const TYPICAL = 3.5;

/** One player's share of one real match still to come. */
interface Piece {
  /** +1 for the home side, -1 for the away side. */
  side: 1 | -1;
  fixture: number;
  teamId: number;
  defence: boolean;
  mean: number;
  variance: number;
}

export interface Outlook {
  /** Points still expected from players yet to finish. */
  mean: number;
  /** Variance of those points, allowing for teammates moving together. */
  variance: number;
  /** Counting players with some or all of a game left. */
  left: number;
}

function piecesOf(squad: ChanceSquad, gw: LiveGameweek, expected: ExpectedPerGame, side: 1 | -1, trust = 1): { pieces: Piece[]; left: number } {
  const pieces: Piece[] = [];
  let left = 0;
  for (const p of squad.players) {
    if (!p.counts) continue;
    if (p.status !== "to-play" && p.status !== "playing") continue;
    const per = Math.max(0, expected(p.element));
    let any = false;
    for (const f of gamesOf(p.teamId, gw)) {
      const share = shareLeft(f, per);
      if (share <= 0) continue;
      any = true;
      pieces.push({ side, fixture: f.id, teamId: p.teamId, defence: isDefence(p), mean: (TYPICAL + trust * (per - TYPICAL)) * share, variance: spread(per) * share });
    }
    if (any) left += 1;
  }
  return { pieces, left };
}

function isDefence(p: Pick<LivePlayer, "position">): boolean {
  return p.position === "GKP" || p.position === "DEF";
}

/** How much of a player's usual game is still to come in this match. */
function shareLeft(f: LiveFixture, per: number): number {
  if (f.finished || f.finishedProvisional) return 0;
  if (!f.started) return 1;
  // Already on the pitch: his appearance points are in, the rest is spread
  // over the minutes left.
  const rest = Math.max(0, 90 - f.minutes) / 90;
  return rest * (Math.max(0, per - APPEARANCE) / Math.max(per, 1));
}

function link(a: Piece, b: Piece): number {
  if (a.fixture !== b.fixture) return 0;
  if (a.teamId === b.teamId) return a.defence && b.defence ? LINK.sameDefence : LINK.sameClub;
  return a.defence !== b.defence ? LINK.defenceVsAttack : LINK.opponents;
}

/** Mean and variance of (home's points to come - away's points to come). */
function margin(pieces: Piece[]): { mean: number; variance: number } {
  let mean = 0;
  let variance = 0;
  for (let i = 0; i < pieces.length; i++) {
    const a = pieces[i];
    mean += a.side * a.mean;
    variance += a.variance;
    for (let j = i + 1; j < pieces.length; j++) {
      const b = pieces[j];
      const r = link(a, b);
      if (r !== 0) variance += 2 * a.side * b.side * r * Math.sqrt(a.variance * b.variance);
    }
  }
  return { mean, variance: Math.max(0, variance) };
}

/** What a squad can still add this gameweek. */
export function outlook(squad: ChanceSquad, gw: LiveGameweek, expected: ExpectedPerGame): Outlook {
  const { pieces, left } = piecesOf(squad, gw, expected, 1);
  const m = margin(pieces);
  return { mean: m.mean, variance: m.variance, left };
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
export function winChance(home: ChanceSquad, away: ChanceSquad, gw: LiveGameweek, expected: ExpectedPerGame): WinChance {
  const pieces = [...piecesOf(home, gw, expected, 1, TRUST).pieces, ...piecesOf(away, gw, expected, -1, TRUST).pieces];
  const m = margin(pieces);
  if (m.variance <= 0.01) {
    const now = home.score - away.score;
    return { home: now > 0 ? 1 : 0, draw: now === 0 ? 1 : 0, away: now < 0 ? 1 : 0 };
  }
  const lead = home.score - away.score + m.mean;
  const sd = Math.sqrt(m.variance);
  // Points are whole, so a draw is the final margin landing within half a point of 0.
  const homeWin = 1 - phi((0.5 - lead) / sd);
  const awayWin = phi((-0.5 - lead) / sd);
  return { home: homeWin, draw: Math.max(0, 1 - homeWin - awayWin), away: awayWin };
}

/**
 * A player's usual points for one game: our own estimate (mostly points per
 * game, some recent form), blended half and half with FPL's own forecast for
 * this gameweek when there is one. FPL's covers the whole gameweek, so it's
 * split across a double.
 */
export function usualPoints(
  own: (element: number) => number,
  fpl: (element: number) => number | null,
  gamesThisWeek: (element: number) => number,
): ExpectedPerGame {
  return (el) => {
    const mine = own(el);
    const theirs = fpl(el);
    if (theirs === null) return mine;
    return 0.5 * mine + 0.5 * (theirs / Math.max(1, gamesThisWeek(el)));
  };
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
