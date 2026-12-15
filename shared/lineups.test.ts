import { describe, expect, it } from "vitest";
import type { Gameweek } from "./gameweek";
import { benchBlunders, bestXi, lineupTable, lineupWeeks } from "./lineups";
import type { SquadRules } from "./types";

const rules: SquadRules = {
  play: 11,
  select: { GKP: 2, DEF: 5, MID: 5, FWD: 3 },
  minPlay: { GKP: 1, DEF: 3, MID: 2, FWD: 1 },
  maxPlay: { GKP: 1, DEF: 5, MID: 5, FWD: 3 },
};

// Ids 1-2 GKP, 3-7 DEF, 8-12 MID, 13-15 FWD.
const pos = (el: number) => (el <= 2 ? "GKP" : el <= 7 ? "DEF" : el <= 12 ? "MID" : "FWD") as "GKP" | "DEF" | "MID" | "FWD";

function gw(event: number, points: Record<number, number>, played: number[], bench: number[]): Gameweek {
  return { event, points, squads: { 100: { played, bench } } };
}

describe("bestXi", () => {
  it("keeps one keeper and a legal formation", () => {
    const pts: Record<number, number> = { 1: 2, 2: 15, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 9, 9: 9, 10: 9, 11: 9, 12: 9, 13: 9, 14: 9, 15: 9 };
    const best = bestXi(
      Array.from({ length: 15 }, (_, i) => i + 1),
      (el) => pts[el] ?? 0,
      pos,
      rules,
    );
    // 1 keeper (15), 3 defenders (3), 5 mids (45), 2 of 3 forwards (18) = 81.
    expect(best.points).toBe(15 + 3 + 45 + 18);
    expect(best.xi.filter((el) => el <= 2)).toEqual([2]);
    expect(best.xi).toHaveLength(11);
  });
});

describe("lineupWeeks", () => {
  const played = [1, 3, 4, 5, 6, 8, 9, 10, 11, 13, 14];
  const bench = [2, 7, 12, 15];

  it("finds points left on the bench and who should have swapped", () => {
    const weeks = lineupWeeks([gw(1, { 1: 1, 3: 2, 4: 2, 5: 2, 6: 0, 8: 2, 9: 2, 10: 2, 11: 2, 13: 2, 14: 2, 12: 10 }, played, bench)], pos, rules);
    expect(weeks[0].scored).toBe(19);
    // Swap the 0-point defender for the 10-point midfielder (3-5-2 is legal).
    expect(weeks[0].best).toBe(29);
    expect(weeks[0].missed).toBe(10);
    expect(weeks[0].shouldHavePlayed).toEqual([{ element: 12, points: 10 }]);
    expect(weeks[0].shouldHaveBenched).toEqual([{ element: 6, points: 0 }]);
  });

  it("counts a perfect week and builds the table", () => {
    const weeks = lineupWeeks(
      [gw(1, { 3: 5 }, played, bench), gw(2, { 12: 4 }, played, bench)],
      pos,
      rules,
    );
    const [row] = lineupTable(weeks);
    expect(row.perfect).toBe(1);
    expect(row.missed).toBe(4);
    expect(row.efficiency).toBeCloseTo(5 / 9);
    expect(row.worst?.event).toBe(2);
    expect(benchBlunders(weeks).map((w) => w.event)).toEqual([2]);
  });
});
