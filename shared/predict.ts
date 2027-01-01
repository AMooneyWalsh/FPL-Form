// Predicted scores for a gameweek that hasn't started. Before the deadline
// nobody knows the XIs, so each squad gets its best legal XI on expected
// points. Uses the same expected points as the live win chance
// (winchance.ts), so the two agree once the games begin.

import { bestXi } from "./lineups";
import { gamesOf, type LiveGameweek } from "./live";
import type { Forecast, GameweekOutlook, Player, PredictionSnapshot, SquadRules } from "./types";
import { isOut } from "./waivers";
import { outlook, usualPoints, winChance, type ChanceSquad, type ExpectedPerGame, type WinChance } from "./winchance";

/** FPL's own expected points for one gameweek, or null if it has none for it. */
export function forecastPoints(forecast: Forecast | null, event: number): Record<string, number> | null {
  if (!forecast) return null;
  if (forecast.event === event) return forecast.points;
  return forecast.next?.event === event ? forecast.next.points : null;
}

/**
 * How much fixture difficulty and minutes move a player's expected points.
 * Measured on 2026/27 GW6-18 (docs/handover.md): each step of difficulty from
 * the middle (3) is worth 10%, and someone who hasn't played lately loses half.
 */
const PER_DIFFICULTY_STEP = 0.1;
const MINUTES_WEIGHT = 0.5;

/** Share of his club's recent minutes a player has been on the pitch for, 0 to 1. 1 when there's nothing to go on. */
export function minutesShare(p: Player, outlook: GameweekOutlook): number {
  const games = outlook.games[p.teamId] ?? 0;
  return games === 0 ? 1 : Math.min(1, (outlook.minutes[p.id] ?? 0) / (90 * games));
}

/** Multiplier for this gameweek's matches: above 1 for easy ones. A double uses the average. */
export function fixtureFactor(p: Player, gw: LiveGameweek, outlook: GameweekOutlook): number {
  const games = gamesOf(p.teamId, gw);
  if (games.length === 0) return 1;
  const factor = games.map((f) => {
    const d = outlook.difficulty[f.id]?.[f.teamH === p.teamId ? 0 : 1] ?? 3;
    return 1 + PER_DIFFICULTY_STEP * (3 - d);
  });
  return factor.reduce((s, x) => s + x, 0) / factor.length;
}

/**
 * The players and FPL's forecast as they stood at a gameweek's deadline, for
 * comparing expected with actual points once games have started. Anyone FPL
 * added since counts as not available.
 */
export function atDeadline(players: Map<number, Player>, snap: PredictionSnapshot): { players: Map<number, Player>; forecast: Forecast } {
  const then = new Map<number, Player>();
  for (const [id, p] of players) {
    const [form, pointsPerGame, chance] = snap.players[id] ?? [0, 0, 0];
    const doubt = chance !== null && chance < 100;
    then.set(id, {
      ...p,
      form,
      pointsPerGame,
      chanceNext: chance,
      status: chance === 0 ? "i" : doubt ? "d" : "a",
      news: chance === 0 ? "Ruled out before the deadline" : "",
    });
  }
  // The snapshot leaves out anyone FPL forecast no points for.
  const points = Object.fromEntries([...players.values()].flatMap((p) => (p.code === undefined ? [] : [[p.code, snap.forecast[p.code] ?? 0]])));
  return { players: then, forecast: { event: snap.event, points: Object.keys(snap.forecast).length > 0 ? points : {} } };
}

/** FPL's chance of him playing, 0 to 1. Its own forecast already allows for this; our half needs it too. */
export function chanceOfPlaying(p: Player): number {
  if (isOut(p)) return 0;
  return p.chanceNext === null ? 1 : p.chanceNext / 100;
}

const ownEstimate = (p: Player) => 0.6 * p.pointsPerGame + 0.4 * p.form;
const minutesFactor = (share: number) => 1 - MINUTES_WEIGHT + MINUTES_WEIGHT * share;

/** Form, season average, FPL's forecast and fitness, before minutes and fixtures. */
function usualFor(players: Map<number, Player>, gw: LiveGameweek, forecast: Forecast | null): ExpectedPerGame {
  const theirs = forecastPoints(forecast, gw.event);
  const usual = usualPoints(
    (el) => {
      const p = players.get(el);
      return p ? ownEstimate(p) * chanceOfPlaying(p) : 2;
    },
    (el) => {
      const code = players.get(el)?.code;
      return code === undefined ? null : (theirs?.[code] ?? null);
    },
    (el) => gamesOf(players.get(el)?.teamId, gw).length,
  );
  return (el) => {
    const p = players.get(el);
    // FPL's forecast can lag behind the injury news.
    return p && isOut(p) ? 0 : usual(el);
  };
}

/**
 * What each player should score per game this gameweek: 0.6 x points per game +
 * 0.4 x form, half and half with FPL's forecast, then adjusted for his
 * fitness, how much he's been playing and how hard his match is.
 */
export function expectedPerGame(players: Map<number, Player>, gw: LiveGameweek, forecast: Forecast | null, outlook: GameweekOutlook | null): ExpectedPerGame {
  const usual = usualFor(players, gw, forecast);
  if (outlook?.event !== gw.event) return usual;
  return (el) => {
    const p = players.get(el);
    return p ? usual(el) * minutesFactor(minutesShare(p, outlook)) * fixtureFactor(p, gw, outlook) : usual(el);
  };
}

/**
 * Expected points while a gameweek is on: the deadline's numbers, with nobody
 * ruled out since. FPL's form and forecast keep moving after the deadline (games
 * over 30 days old drop out each day), which cut a whole team's projected score
 * before any of them had played.
 */
export function liveExpected(atDeadline: ExpectedPerGame, now: Map<number, Player>): ExpectedPerGame {
  return (el) => {
    const p = now.get(el);
    return p && isOut(p) ? 0 : atDeadline(el);
  };
}

/** Where a player's expected points come from. usual + fitness + minutes + fixture = total, to one decimal place. */
export interface PointsWhy {
  usual: number;
  fitness: number;
  minutes: number;
  fixture: number;
  total: number;
  /** Chance of playing, 0 to 1. */
  chance: number;
  /** FPL's own forecast for the gameweek, when it's part of `usual`. */
  forecast: number | null;
  /** Share of recent minutes, 0 to 1. Null when we don't know. */
  share: number | null;
  games: { fixture: number; opponent: string; home: boolean; difficulty: number | null; kickoff: string | null }[];
}

/** Explains expectedPerGame for one player, as steps that add up once rounded. */
export function explainPoints(
  p: Player,
  players: Map<number, Player>,
  gw: LiveGameweek,
  forecast: Forecast | null,
  outlookNow: GameweekOutlook | null,
  clubName: (teamId: number) => string,
): PointsWhy {
  const outlook = outlookNow?.event === gw.event ? outlookNow : null;
  const fixtures = gamesOf(p.teamId, gw);
  const n = fixtures.length;
  const chance = chanceOfPlaying(p);
  const share = outlook ? minutesShare(p, outlook) : null;
  const fit = usualFor(players, gw, forecast)(p.id) * n;
  // FPL's forecast for a doubt is already marked down, so start from our own estimate.
  const usual = chance < 1 ? ownEstimate(p) * n : fit;
  const played = fit * (share === null ? 1 : minutesFactor(share));
  const total = played * (outlook ? fixtureFactor(p, gw, outlook) : 1);
  // Round the running totals, not the steps, so what's shown always adds up.
  const r = (x: number) => Math.round(x * 10) / 10;
  const step = (from: number, to: number) => r(r(to) - r(from));
  return {
    usual: r(usual),
    fitness: step(usual, fit),
    minutes: step(fit, played),
    fixture: step(played, total),
    total: r(total),
    chance,
    forecast: chance < 1 || p.code === undefined ? null : (forecastPoints(forecast, gw.event)?.[p.code] ?? null),
    share,
    games: fixtures.map((f) => {
      const home = f.teamH === p.teamId;
      return { fixture: f.id, opponent: clubName(home ? f.teamA : f.teamH), home, difficulty: outlook?.difficulty[f.id]?.[home ? 0 : 1] ?? null, kickoff: f.kickoff };
    }),
  };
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
