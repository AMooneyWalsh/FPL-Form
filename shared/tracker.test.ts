import { describe, expect, it } from "vitest";
import leagueJson from "../fixtures/league-634-details.json";
import { LIKELY, UNLIKELY, pointsByWeek, pointsHistory } from "./tracker";
import type { LeagueDetails } from "./types";

const league = leagueJson as unknown as LeagueDetails;
const ids = league.league_entries.map((e) => e.entry_id);

describe("pointsHistory (real fixture list)", () => {
  const h = pointsHistory(league, { runs: 1500 });
  // A manager with every line drawn late in the season (a strong one may never look doomed).
  const id = ids.find((m) => {
    const l = h.lines(m);
    return [l.forfeitUpTo, l.clearFrom, l.raceFrom, l.prizeFrom].every((x) => x[20] !== null && x[38] !== null);
  })!;

  it("counts each manager once per gameweek per run, four forfeits and three prizes per run", () => {
    for (const e of [1, 10, 38]) {
      let forfeits = 0;
      let prizes = 0;
      for (const m of ids) {
        let seasons = 0;
        for (let p = 0; p <= 3 * h.stop; p++) {
          const c = h.at(m, e, p);
          seasons += c.seasons;
          forfeits += c.forfeits;
          prizes += c.prizes;
        }
        expect(seasons).toBe(1500);
      }
      expect(forfeits).toBe(1500 * 4);
      expect(prizes).toBe(1500 * 3);
    }
  });

  it("stacks the lines in order and lets them rise through the season", () => {
    const l = h.lines(id);
    for (let e = 1; e <= h.stop; e++) {
      const [f, c, r, p] = [l.forfeitUpTo[e], l.clearFrom[e], l.raceFrom[e], l.prizeFrom[e]];
      if (f !== null && c !== null) expect(c).toBeGreaterThan(f);
      if (r !== null && p !== null) expect(p).toBeGreaterThan(r);
    }
    // By the end there's a real mid table.
    expect(l.raceFrom[38]!).toBeGreaterThan(l.clearFrom[38]!);
    for (const line of [l.forfeitUpTo, l.clearFrom, l.raceFrom, l.prizeFrom]) expect(line[38]!).toBeGreaterThan(line[20]!);
  });

  it("near the end, matches its own definitions", () => {
    const l = h.lines(id);
    const e = 36;
    const share = (p: number, k: "forfeits" | "prizes") => {
      // Pool neighbouring totals, as the lines are smoothed.
      const cs = [p - 1, p, p + 1].map((q) => h.at(id, e, q));
      return cs.reduce((a, c) => a + c[k], 0) / cs.reduce((a, c) => a + c.seasons, 0);
    };
    expect(share(l.prizeFrom[e]! + 1, "prizes")).toBeGreaterThan(LIKELY - 0.1);
    expect(share(l.raceFrom[e]! - 2, "prizes")).toBeLessThan(UNLIKELY + 0.05);
    expect(share(l.clearFrom[e]! + 1, "forfeits")).toBeLessThan(UNLIKELY + 0.05);
    expect(share(l.forfeitUpTo[e]! - 1, "forfeits")).toBeGreaterThan(LIKELY - 0.1);
  });

  it("asks a weaker squad for more points", () => {
    const strength = new Map(ids.map((m) => [m, m === ids[0] ? 40 : m === ids[1] ? 80 : 60]));
    const s = pointsHistory(league, { runs: 3000, strength });
    expect(s.lines(ids[0]).clearFrom[20]!).toBeGreaterThan(s.lines(ids[1]).clearFrom[20]!);
    expect(s.lines(ids[0]).raceFrom[20]!).toBeGreaterThan(s.lines(ids[1]).raceFrom[20]!);
  });

  it("is repeatable with the same seed", () => {
    const a = pointsHistory(league, { runs: 200, seed: 3 });
    const b = pointsHistory(league, { runs: 200, seed: 3 });
    expect(a.lines(id)).toEqual(b.lines(id));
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
