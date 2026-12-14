import { describe, expect, it } from "vitest";
import live5 from "../fixtures/event-5-live.json";
import type { Gameweek } from "./gameweek";
import { rankBy, scoringTable, toPointsBreakdown, type RawExplainLive } from "./scoring";

describe("toPointsBreakdown (real GW5)", () => {
  const b = toPointsBreakdown(5, live5 as unknown as RawExplainLive);
  it("keeps only players with points-scoring actions", () => {
    for (const p of Object.values(b.players)) {
      for (const [, pts] of Object.values(p)) expect(pts).not.toBe(0);
    }
  });
  it("adds up to every player's total", () => {
    const raw = live5 as unknown as { elements: Record<string, { stats: { total_points: number } }> };
    for (const [id, el] of Object.entries(raw.elements)) {
      const sum = Object.values(b.players[Number(id)] ?? {}).reduce((s, [, p]) => s + p, 0);
      expect(sum).toBe(el.stats.total_points);
    }
  });
});

describe("scoringTable", () => {
  const gw: Gameweek = { event: 1, points: {}, squads: { 10: { played: [1, 2], bench: [3] }, 20: { played: [3], bench: [] } } };
  const b = {
    event: 1,
    players: {
      1: { goals_scored: [2, 8] as [number, number], yellow_cards: [1, -1] as [number, number] },
      2: { assists: [1, 3] as [number, number] },
      3: { goals_scored: [1, 4] as [number, number], red_cards: [1, -3] as [number, number] },
    },
  };
  const pos = { 1: "FWD", 2: "MID", 3: "DEF" } as const;
  gw.points = { 1: 7, 2: 3, 3: 1 };
  const rows = scoringTable([gw], [b], (el) => pos[el as 1 | 2 | 3]);
  it("counts only the players who played", () => {
    const a = rows.find((r) => r.entryId === 10)!;
    expect(a.stats.goals_scored).toEqual({ count: 2, points: 8 });
    expect(a.total).toBe(10);
    const c = rows.find((r) => r.entryId === 20)!;
    expect(c.stats.goals_scored.points).toBe(4);
    expect(c.total).toBe(1);
  });
  it("adds up points by position for the players who played", () => {
    expect(rows.find((r) => r.entryId === 10)!.byPosition).toEqual({ GKP: 0, DEF: 0, MID: 3, FWD: 7 });
    expect(rows.find((r) => r.entryId === 20)!.byPosition.DEF).toBe(1);
  });
  it("ranks gains biggest first and losses worst first", () => {
    expect(rankBy(rows, "goals_scored").map((r) => r.entryId)).toEqual([10, 20]);
    expect(rankBy(rows, "red_cards").map((r) => r.entryId)).toEqual([20, 10]);
  });
});
