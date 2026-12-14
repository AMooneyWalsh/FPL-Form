// Where each manager's points came from: goals, assists, clean sheets, saves,
// bonus and so on, plus the points lost to cards, own goals and goals
// conceded. Only players in the XI that counted (after auto-subs) are included,
// so every manager's totals add up to their real scores.

import type { Gameweek } from "./gameweek";

/** The scoring actions FPL explains, in the order we show them. */
export const SCORING_STATS = [
  "goals_scored",
  "assists",
  "clean_sheets",
  "saves",
  "penalties_saved",
  "defensive_contribution",
  "minutes",
  "bonus",
  "goals_conceded",
  "yellow_cards",
  "red_cards",
  "own_goals",
  "penalties_missed",
] as const;
export type ScoringStat = (typeof SCORING_STATS)[number];

/** One player's gameweek: per action, [how many, points]. Zero-point actions are left out. */
export type PlayerBreakdown = Partial<Record<ScoringStat, [number, number]>>;

export interface PointsBreakdown {
  event: number;
  players: Record<number, PlayerBreakdown>;
}

export interface RawExplainLive {
  elements: Record<string, { explain?: [{ stat: string; value: number; points: number }[], number][] }>;
}

const KNOWN = new Set<string>(SCORING_STATS);

/** Shrinks FPL's live response to just the points each player got for each action. */
export function toPointsBreakdown(event: number, raw: RawExplainLive): PointsBreakdown {
  const players: Record<number, PlayerBreakdown> = {};
  for (const [id, el] of Object.entries(raw.elements)) {
    const out: PlayerBreakdown = {};
    // A double gameweek has one list per match: add them together.
    for (const [items] of el.explain ?? []) {
      for (const x of items) {
        if (!KNOWN.has(x.stat) || x.points === 0) continue;
        const cur = out[x.stat as ScoringStat] ?? [0, 0];
        out[x.stat as ScoringStat] = [cur[0] + x.value, cur[1] + x.points];
      }
    }
    if (Object.keys(out).length > 0) players[Number(id)] = out;
  }
  return { event, players };
}

export interface ScoringRow {
  entryId: number;
  /** Per action: how many times (goals, cards...) and the points it was worth. */
  stats: Record<ScoringStat, { count: number; points: number }>;
  /** All points from players who counted. Equals the sum of their scores. */
  total: number;
  /** Points from players who counted, by the player's position. */
  byPosition: Record<Position, number>;
}

export type Position = "GKP" | "DEF" | "MID" | "FWD";
export const POSITIONS: Position[] = ["GKP", "DEF", "MID", "FWD"];

function emptyStats(): ScoringRow["stats"] {
  return Object.fromEntries(SCORING_STATS.map((s) => [s, { count: 0, points: 0 }])) as ScoringRow["stats"];
}

/**
 * Every manager's points by action across the season, counting only the
 * players who played for them each week. Gameweeks without a breakdown are skipped.
 */
export function scoringTable(
  gameweeks: Gameweek[],
  breakdowns: PointsBreakdown[],
  positionOf: (element: number) => Position | undefined = () => undefined,
): ScoringRow[] {
  const byEvent = new Map(breakdowns.map((b) => [b.event, b]));
  const rows = new Map<number, ScoringRow>();
  for (const gw of gameweeks) {
    const b = byEvent.get(gw.event);
    for (const [id, squad] of Object.entries(gw.squads)) {
      const entryId = Number(id);
      let row = rows.get(entryId);
      if (!row) rows.set(entryId, (row = { entryId, stats: emptyStats(), total: 0, byPosition: { GKP: 0, DEF: 0, MID: 0, FWD: 0 } }));
      // Positions come from each player's points, so they don't need the breakdown.
      for (const el of squad.played) {
        const pos = positionOf(el);
        if (pos) row.byPosition[pos] += gw.points[el] ?? 0;
      }
      if (!b) continue;
      for (const el of squad.played) {
        for (const [stat, [count, points]] of Object.entries(b.players[el] ?? {})) {
          const s = row.stats[stat as ScoringStat];
          s.count += count;
          s.points += points;
          row.total += points;
        }
      }
    }
  }
  return [...rows.values()];
}

/** Rows sorted by one action's points, biggest first (or most negative first for losses). */
export function rankBy(rows: ScoringRow[], stat: ScoringStat): ScoringRow[] {
  const sign = rows.some((r) => r.stats[stat].points < 0) ? 1 : -1;
  return [...rows].sort((a, b) => sign * (a.stats[stat].points - b.stats[stat].points) || a.entryId - b.entryId);
}
