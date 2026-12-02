import { describe, expect, it } from "vitest";
import leagueJson from "../fixtures/league-634-details.json";
import { DOOMED, SAFE, pointsByWeek, pointsHistory } from "./tracker";
import type { LeagueDetails } from "./types";

const league = leagueJson as unknown as LeagueDetails;
const ids = league.league_entries.map((e) => e.entry_id);

describe("pointsHistory (real fixture list)", () => {
  const h = pointsHistory(league, { runs: 1500 });
  // A manager with both lines drawn late in the season (a strong one may never look doomed).
  const id = ids.find((m) => h.safeFrom(m)[20] !== null && h.doomedAt(m)[20] !== null && h.doomedAt(m)[38] !== null)!;

  it("counts each manager once per gameweek per run, and four forfeits per run", () => {
    for (const e of [1, 10, 38]) {
      let all = 0;
      let forfeits = 0;
      for (const m of ids) {
        let seasons = 0;
        for (let p = 0; p <= 3 * h.stop; p++) {
          seasons += h.at(m, e, p).seasons;
          forfeits += h.at(m, e, p).forfeits;
        }
        expect(seasons).toBe(1500);
        all += seasons;
      }
      expect(all).toBe(1500 * 14);
      expect(forfeits).toBe(1500 * 4);
    }
  });

  it("draws the safe line above the forfeit line, both rising through the season", () => {
    const safe = h.safeFrom(id);
    const doomed = h.doomedAt(id);
    for (let e = 1; e <= h.stop; e++) {
      if (safe[e] !== null && doomed[e] !== null) expect(safe[e]!).toBeGreaterThan(doomed[e]!);
    }
    expect(safe[38]!).toBeGreaterThan(safe[10]!);
    expect(doomed[38]!).toBeGreaterThan(doomed[12] ?? -1);
  });

  it("matches its own definitions of safe and doomed", () => {
    const e = 20;
    const s = h.at(id, e, h.safeFrom(id)[e]!);
    expect(s.forfeits / s.seasons).toBeLessThan(SAFE);
    const d = h.at(id, e, h.doomedAt(id)[e]!);
    expect(d.forfeits / d.seasons).toBeGreaterThan(DOOMED);
  });

  it("asks a weaker squad for more points to be safe", () => {
    const strength = new Map(ids.map((m) => [m, m === ids[0] ? 40 : m === ids[1] ? 80 : 60]));
    const s = pointsHistory(league, { runs: 3000, strength });
    expect(s.safeFrom(ids[0])[20]!).toBeGreaterThan(s.safeFrom(ids[1])[20]!);
  });

  it("is repeatable with the same seed", () => {
    const a = pointsHistory(league, { runs: 200, seed: 3 });
    const b = pointsHistory(league, { runs: 200, seed: 3 });
    expect(a.safeFrom(id)).toEqual(b.safeFrom(id));
    expect(a.at(id, 15, 20)).toEqual(b.at(id, 15, 20));
  });
});

describe("pointsByWeek", () => {
  it("adds 3 for a win and 1 for a draw, week by week", () => {
    const line = pointsByWeek(league, ids[0]);
    expect(line[0]).toBe(0);
    for (let i = 1; i < line.length; i++) expect([0, 1, 3]).toContain(line[i] - line[i - 1]);
  });
});
