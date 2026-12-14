import { describe, expect, it } from "vitest";
import type { Gameweek } from "./gameweek";
import { injuriesNow, missChance, missedGames } from "./injuries";
import type { PointsBreakdown } from "./scoring";
import type { Player } from "./types";

const player = (id: number, status: string, chanceNext: number | null, ppg: number) =>
  ({ id, status, chanceNext, pointsPerGame: ppg, teamId: 1 }) as unknown as Player;

describe("injuriesNow", () => {
  it("weights each flagged player by points per game and chance of missing", () => {
    expect(missChance(player(1, "i", null, 5))).toBe(1);
    expect(missChance(player(1, "d", 75, 5))).toBeCloseTo(0.25);
    const rows = injuriesNow([player(1, "i", null, 6), player(2, "d", 75, 4), player(3, "a", null, 9)], new Map([[1, 10], [2, 10], [3, 10]]), [10, 20]);
    expect(rows[0]).toMatchObject({ entryId: 10, out: 1, doubtful: 1 });
    expect(rows[0].impact).toBeCloseTo(7);
    expect(rows[1].impact).toBe(0);
  });
});

describe("missedGames", () => {
  const gw = (event: number): Gameweek => ({ event, points: { 1: 6 }, squads: { 10: { played: [1], bench: [] } } });
  const b = (event: number, mins: number): PointsBreakdown => ({ event, players: {}, played: mins ? { 1: [mins, 0, 0, 0] } : {}, teams: [1] });
  it("counts a regular who got no minutes while his club played", () => {
    const gws = [1, 2, 3, 4].map(gw);
    const { rows } = missedGames(gws, [b(1, 90), b(2, 90), b(3, 0), b(4, 0)], [{ id: 1, teamId: 1 }], 4);
    // GW3: played 2 of last... only 2 matches so far, not yet a regular. GW4: 2 of last 3, so counted.
    expect(rows[0]).toMatchObject({ entryId: 10, missed: 1 });
    expect(rows[0].pointsLost).toBeCloseTo(6);
  });
  it("ignores the gameweek still being played", () => {
    const gws = [1, 2, 3, 4].map(gw);
    const { rows } = missedGames(gws, [b(1, 90), b(2, 90), b(3, 90), b(4, 0)], [{ id: 1, teamId: 1 }], 3);
    expect(rows[0].missed).toBe(0);
  });
});
