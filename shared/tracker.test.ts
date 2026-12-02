import { describe, expect, it } from "vitest";
import leagueJson from "../fixtures/league-634-details.json";
import { DOOMED, SAFE, pointsByWeek, pointsHistory } from "./tracker";
import type { LeagueDetails } from "./types";

const league = leagueJson as unknown as LeagueDetails;

describe("pointsHistory (real fixture list)", () => {
  const h = pointsHistory(league, { runs: 1500 });

  it("counts every manager once per gameweek per run", () => {
    for (const e of [1, 10, 38]) {
      let seasons = 0;
      let forfeits = 0;
      for (let p = 0; p <= 3 * h.stop; p++) {
        seasons += h.at(e, p).seasons;
        forfeits += h.at(e, p).forfeits;
      }
      expect(seasons).toBe(1500 * 14);
      expect(forfeits).toBe(1500 * 4);
    }
  });

  it("draws the safe line above the forfeit line, both rising through the season", () => {
    for (let e = 1; e <= h.stop; e++) {
      const s = h.safeFrom[e];
      const d = h.doomedAt[e];
      if (s !== null && d !== null) expect(s).toBeGreaterThan(d);
    }
    expect(h.safeFrom[38]!).toBeGreaterThan(h.safeFrom[10]!);
    expect(h.doomedAt[38]!).toBeGreaterThan(h.doomedAt[12] ?? -1);
  });

  it("matches its own definitions of safe and doomed", () => {
    const e = 20;
    const s = h.at(e, h.safeFrom[e]!);
    expect(s.forfeits / s.seasons).toBeLessThan(SAFE);
    const d = h.at(e, h.doomedAt[e]!);
    expect(d.forfeits / d.seasons).toBeGreaterThan(DOOMED);
  });

  it("is repeatable with the same seed", () => {
    const a = pointsHistory(league, { runs: 200, seed: 3 });
    const b = pointsHistory(league, { runs: 200, seed: 3 });
    expect(a.safeFrom).toEqual(b.safeFrom);
    expect(a.at(15, 20)).toEqual(b.at(15, 20));
  });
});

describe("pointsByWeek", () => {
  it("adds 3 for a win and 1 for a draw, week by week", () => {
    const id = league.league_entries[0].entry_id;
    const line = pointsByWeek(league, id);
    expect(line[0]).toBe(0);
    for (let i = 1; i < line.length; i++) expect([0, 1, 3]).toContain(line[i] - line[i - 1]);
  });
});
