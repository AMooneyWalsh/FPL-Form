// Predicted scores for a gameweek that hasn't started. Before the deadline
// nobody knows the XIs, so each squad gets its best legal XI on expected
// points. Uses the same expected points as the live win chance
// (winchance.ts), so the two agree once the games begin.

import { bestXi } from "./lineups";
import { gamesOf, type LiveGameweek } from "./live";
import type { Forecast, Player, SquadRules } from "./types";
import { isOut } from "./waivers";
import { outlook, usualPoints, winChance, type ChanceSquad, type ExpectedPerGame, type WinChance } from "./winchance";

/** FPL's own expected points for one gameweek, or null if it has none for it. */
export function forecastPoints(forecast: Forecast | null, event: number): Record<string, number> | null {
  if (!forecast) return null;
  if (forecast.event === event) return forecast.points;
  return forecast.next?.event === event ? forecast.next.points : null;
}

/** What each player usually scores in a game: 0.6 x points per game + 0.4 x form, half and half with FPL's forecast. */
export function expectedPerGame(players: Map<number, Player>, gw: LiveGameweek, forecast: Forecast | null, chance: (p: Player) => number = () => 1): ExpectedPerGame {
  const theirs = forecastPoints(forecast, gw.event);
  return usualPoints(
    (el) => {
      const p = players.get(el);
      return p ? (0.6 * p.pointsPerGame + 0.4 * p.form) * chance(p) : 2;
    },
    (el) => {
      const code = players.get(el)?.code;
      return code === undefined ? null : (theirs?.[code] ?? null);
    },
    (el) => gamesOf(players.get(el)?.teamId, gw).length,
  );
}

/** FPL's chance of him playing the next gameweek, 0 to 1. Its own forecast already allows for this; our half needs it too. */
export function chanceOfPlaying(p: Player): number {
  if (isOut(p)) return 0;
  return p.chanceNext === null ? 1 : p.chanceNext / 100;
}

/** The best legal XI on expected points, as a squad with everything still to play. */
export function projectedSquad(squad: Player[], gw: LiveGameweek, rules: SquadRules, expected: ExpectedPerGame): ChanceSquad {
  const byId = new Map(squad.map((p) => [p.id, p]));
  const total = (el: number) => expected(el) * gamesOf(byId.get(el)?.teamId, gw).length;
  const { xi } = bestXi([...byId.keys()], total, (el) => byId.get(el)?.position, rules);
  return {
    score: 0,
    players: xi.map((el) => {
      const p = byId.get(el)!;
      return { element: el, teamId: p.teamId, position: p.position, counts: true, status: "to-play" };
    }),
  };
}

export interface Prediction {
  /** Expected points, to one decimal place. */
  home: number;
  away: number;
  /** Who the numbers favour. Null when they're level to one decimal place. */
  winner: "home" | "away" | null;
  chance: WinChance;
  /** Each side's XI with every player's expected points this gameweek, in team order. */
  homeXi: PredictedPlayer[];
  awayXi: PredictedPlayer[];
}

export interface PredictedPlayer {
  element: number;
  points: number;
}

export function predictMatch(home: ChanceSquad, away: ChanceSquad, gw: LiveGameweek, expected: ExpectedPerGame): Prediction {
  const xPts = (s: ChanceSquad) => Math.round((s.score + outlook(s, gw, expected).mean) * 10) / 10;
  const xi = (s: ChanceSquad): PredictedPlayer[] =>
    s.players.filter((p) => p.counts).map((p) => ({ element: p.element, points: expected(p.element) * gamesOf(p.teamId, gw).length }));
  const h = xPts(home);
  const a = xPts(away);
  return {
    home: h,
    away: a,
    winner: h === a ? null : h > a ? "home" : "away",
    chance: winChance(home, away, gw, expected),
    homeXi: xi(home),
    awayXi: xi(away),
  };
}
