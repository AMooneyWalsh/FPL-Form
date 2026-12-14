import { describe, expect, it } from "vitest";
import type { Gameweek } from "./gameweek";
import { expectedLuck, playerXPts } from "./expected";
import type { PointsBreakdown } from "./scoring";
import type { LeagueDetails } from "./types";

describe("playerXPts", () => {
  it("swaps goals, assists and clean sheets for their expected versions", () => {
    // A midfielder: 90 mins (2), a goal (5), a yellow (-1). xG 0.4, xA 0.2, xGC 1.
    const x = playerXPts("MID", { minutes: [90, 2], goals_scored: [1, 5], yellow_cards: [1, -1] }, [90, 0.4, 0.2, 1]);
    expect(x).toBeCloseTo(2 - 1 + 0.4 * 5 + 0.2 * 3 + Math.exp(-1) * 1, 6);
  });
  it("charges defenders for expected goals conceded", () => {
    const x = playerXPts("DEF", { minutes: [90, 2] }, [90, 0, 0, 2]);
    // P(CS) = e^-2; E[floor(N/2)] for N~Poisson(2).
    let pairs = 0;
    for (let k = 0; k < 30; k++) {
      let p = Math.exp(-2);
      for (let i = 1; i <= k; i++) p *= 2 / i;
      pairs += p * Math.floor(k / 2);
    }
    expect(x).toBeCloseTo(2 + Math.exp(-2) * 4 - pairs, 4);
  });
  it("gives no clean sheet chance under 60 minutes", () => {
    expect(playerXPts("DEF", { minutes: [30, 1] }, [30, 0, 0, 0])).toBeCloseTo(1, 6);
  });
  it("keeps real points for players who didn't play", () => {
    expect(playerXPts("FWD", undefined, undefined)).toBe(0);
  });
});

describe("expectedLuck", () => {
  const league = {
    league_entries: [
      { id: 1, entry_id: 10 },
      { id: 2, entry_id: 20 },
    ],
    matches: [{ event: 1, finished: true, league_entry_1: 1, league_entry_2: 2, league_entry_1_points: 6, league_entry_2_points: 2 }],
  } as unknown as LeagueDetails;
  const gw: Gameweek = { event: 1, points: { 1: 6, 2: 2 }, squads: { 10: { played: [1], bench: [] }, 20: { played: [2], bench: [] } } };
  const b: PointsBreakdown = {
    event: 1,
    // 10's forward scored a lucky goal off 0.05 xG; 20's forward missed 1.5 xG.
    players: { 1: { minutes: [90, 2], goals_scored: [1, 4] }, 2: { minutes: [90, 2] } },
    played: { 1: [90, 0.05, 0, 0], 2: [90, 1.5, 0, 0] },
  };
  it("replays the match on expected scores", () => {
    const rows = expectedLuck(league, [gw], [b], () => "FWD");
    const a = rows.find((r) => r.entryId === 10)!;
    const z = rows.find((r) => r.entryId === 20)!;
    expect(a.points).toBe(3);
    expect(a.xPoints).toBe(0);
    expect(a.luck).toBe(3);
    expect(z.xPoints).toBe(3);
    expect(a.finishing).toBeCloseTo(6 - 2.2, 6);
  });
});
