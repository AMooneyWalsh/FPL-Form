// Expected points ("xPts"): what each player's afternoon was worth on the
// underlying numbers rather than what went in. Built from FPL's own expected
// goals (xG), expected assists (xA) and expected goals conceded (xGC) for each
// match, using FPL's scoring rules. Everything FPL doesn't model (minutes,
// cards, saves, bonus, defensive contributions, penalties, own goals) counts as
// it happened. See docs/expected-points.md.

import { squadScore, type Gameweek } from "./gameweek";
import { scores } from "./results";
import type { PlayerBreakdown, PointsBreakdown, Position } from "./scoring";
import type { LeagueDetails } from "./types";

/** FPL's scoring for the actions xG/xA/xGC replace (bootstrap-static settings.scoring, checked in regression). */
export const XPTS_RULES = {
  goal: { GKP: 10, DEF: 6, MID: 5, FWD: 4 },
  assist: 3,
  cleanSheet: { GKP: 4, DEF: 4, MID: 1, FWD: 0 },
  /** Per 2 goals conceded. */
  conceded: { GKP: -1, DEF: -1, MID: 0, FWD: 0 },
  /** Minutes needed for a clean sheet. */
  longPlay: 60,
} as const;

/** The actions swapped for their expected versions. */
const REPLACED = ["goals_scored", "assists", "clean_sheets", "goals_conceded"] as const;

/** Chance of exactly k goals when xGC goals are expected (Poisson). */
function poisson(k: number, mean: number): number {
  let p = Math.exp(-mean);
  for (let i = 1; i <= k; i++) p *= mean / i;
  return p;
}

/** Expected value of floor(goals conceded / 2): what the -1 per 2 conceded rule costs on average. */
function expectedPairs(mean: number): number {
  if (mean <= 0) return 0;
  let sum = 0;
  let seen = 0;
  for (let k = 0; k < 40 && seen < 0.999999; k++) {
    const p = poisson(k, mean);
    seen += p;
    sum += p * Math.floor(k / 2);
  }
  return sum;
}

/**
 * One player's expected points for a gameweek. `actual` is his points by
 * action; `played` is [minutes, xG, xA, xGC]. With no minutes he scored
 * nothing either way.
 */
export function playerXPts(position: Position, actual: PlayerBreakdown | undefined, played: [number, number, number, number] | undefined): number {
  if (!played) return Object.values(actual ?? {}).reduce((s, [, p]) => s + p, 0);
  const [minutes, xg, xa, xgc] = played;
  let kept = 0;
  for (const [stat, [, points]] of Object.entries(actual ?? {})) {
    if (!(REPLACED as readonly string[]).includes(stat)) kept += points;
  }
  const r = XPTS_RULES;
  const cleanSheet = minutes >= r.longPlay ? Math.exp(-xgc) * r.cleanSheet[position] : 0;
  return kept + xg * r.goal[position] + xa * r.assist + cleanSheet + r.conceded[position] * expectedPairs(xgc);
}

/** Each manager's expected score in one gameweek: the XI that counted, on expected points. */
export function expectedScores(gw: Gameweek, b: PointsBreakdown, positionOf: (el: number) => Position | undefined): Map<number, number> {
  const out = new Map<number, number>();
  for (const [id, squad] of Object.entries(gw.squads)) {
    let total = 0;
    for (const el of squad.played) {
      const pos = positionOf(el);
      total += pos ? playerXPts(pos, b.players[el], b.played?.[el]) : (gw.points[el] ?? 0);
    }
    out.set(Number(id), total);
  }
  return out;
}

export interface XLuckRow {
  entryId: number;
  played: number;
  /** Real league points, wins, draws and losses. */
  points: number;
  wins: number;
  draws: number;
  losses: number;
  /** The same matches decided on expected scores. */
  xPoints: number;
  xWins: number;
  xDraws: number;
  xLosses: number;
  /** points - xPoints: positive is lucky. */
  luck: number;
  pointsFor: number;
  xFor: number;
  pointsAgainst: number;
  xAgainst: number;
  /** pointsFor - xFor: how far their players beat (or missed) their underlying numbers. */
  finishing: number;
  /** pointsAgainst - xAgainst: how far opponents' players beat theirs. */
  opponents: number;
}

/**
 * Every finished match replayed on expected scores. A match is an expected
 * draw when both expected scores round to the same number. Gameweeks without
 * a breakdown (or saved before expected stats were kept) are left out.
 */
export function expectedLuck(
  details: LeagueDetails,
  gameweeks: Gameweek[],
  breakdowns: PointsBreakdown[],
  positionOf: (el: number) => Position | undefined,
): XLuckRow[] {
  const byEvent = new Map(breakdowns.filter((b) => b.played).map((b) => [b.event, b]));
  const gws = new Map(gameweeks.map((g) => [g.event, g]));
  const xByEvent = new Map<number, Map<number, number>>();
  const rows = new Map<number, XLuckRow>();
  for (const e of details.league_entries) {
    rows.set(e.entry_id, {
      entryId: e.entry_id,
      played: 0,
      points: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      xPoints: 0,
      xWins: 0,
      xDraws: 0,
      xLosses: 0,
      luck: 0,
      pointsFor: 0,
      xFor: 0,
      pointsAgainst: 0,
      xAgainst: 0,
      finishing: 0,
      opponents: 0,
    });
  }
  for (const s of scores(details)) {
    const b = byEvent.get(s.event);
    const gw = gws.get(s.event);
    const row = rows.get(s.entryId);
    if (!b || !gw || !row) continue;
    let xs = xByEvent.get(s.event);
    if (!xs) xByEvent.set(s.event, (xs = expectedScores(gw, b, positionOf)));
    // Use FPL's own score for the real side (it matches the squads; regression checks that).
    const mine = xs.get(s.entryId) ?? squadScore(gw, s.entryId);
    const theirs = xs.get(s.opponent) ?? squadScore(gw, s.opponent);
    row.played++;
    row.pointsFor += s.score;
    row.pointsAgainst += s.against;
    row.xFor += mine;
    row.xAgainst += theirs;
    if (s.result === "W") (row.wins++, (row.points += 3));
    else if (s.result === "D") (row.draws++, (row.points += 1));
    else row.losses++;
    const a = Math.round(mine);
    const z = Math.round(theirs);
    if (a > z) (row.xWins++, (row.xPoints += 3));
    else if (a === z) (row.xDraws++, (row.xPoints += 1));
    else row.xLosses++;
  }
  for (const r of rows.values()) {
    r.luck = r.points - r.xPoints;
    r.finishing = r.pointsFor - r.xFor;
    r.opponents = r.pointsAgainst - r.xAgainst;
  }
  return [...rows.values()].sort((a, b) => b.xPoints - a.xPoints || b.xFor - a.xFor);
}
