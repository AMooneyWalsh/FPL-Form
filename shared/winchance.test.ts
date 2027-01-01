import { describe, expect, it } from "vitest";
import type { LiveFixture, LiveGameweek, LivePlayer, LiveSquad } from "./live";
import { asPercents, outlook, usualPoints, winChance } from "./winchance";

const fixture = (id: number, teamH: number, teamA: number, o: Partial<LiveFixture> = {}): LiveFixture =>
  ({ id, kickoff: null, started: false, finished: false, finishedProvisional: false, minutes: 0, teamH, teamA, scoreH: null, scoreA: null, bonusInPoints: false, bonusConfirmed: false, bps: [], events: {}, ...o }) as LiveFixture;

const player = (element: number, teamId: number, status: LivePlayer["status"], counts = true, position: LivePlayer["position"] = "MID"): LivePlayer =>
  ({ element, teamId, status, counts, points: 0, position }) as LivePlayer;

const squad = (score: number, players: LivePlayer[]): LiveSquad => ({ entryId: 1, players, score, started: 0, toPlay: 0, benchPoints: 0, officialSubs: false, settled: false });

const gw = (fixtures: LiveFixture[]) => ({ event: 1, fixtures }) as unknown as LiveGameweek;

describe("winChance", () => {
  it("is certain once nothing is left", () => {
    const g = gw([fixture(1, 1, 2, { started: true, finished: true, minutes: 90 })]);
    const c = winChance(squad(50, [player(1, 1, "played")]), squad(40, [player(2, 2, "played")]), g, () => 4);
    expect(c).toEqual({ home: 1, draw: 0, away: 0 });
  });

  it("is even when both sides are level with the same left to play", () => {
    const g = gw([fixture(1, 1, 2)]);
    const c = winChance(squad(30, [player(1, 1, "to-play")]), squad(30, [player(2, 2, "to-play")]), g, () => 5);
    expect(c.home).toBeCloseTo(c.away, 6);
    expect(c.home + c.draw + c.away).toBeCloseTo(1, 6);
  });

  it("favours the side with more players to come", () => {
    const g = gw([fixture(1, 1, 2)]);
    const home = squad(30, [player(1, 1, "to-play"), player(3, 1, "to-play"), player(5, 1, "to-play")]);
    const away = squad(32, [player(2, 2, "played")]);
    const c = winChance(home, away, g, () => 5);
    expect(c.home).toBeGreaterThan(0.8);
  });

  it("doesn't get carried away by expected points, but keeps full credit for points scored", () => {
    const g = gw([fixture(1, 1, 2)]);
    const eleven = (from: number, team: number) => Array.from({ length: 11 }, (_, i) => player(from + i, team, "to-play"));
    const better = winChance(squad(0, eleven(1, 1)), squad(0, eleven(101, 2)), g, (el) => (el < 100 ? 4.5 : 3.5));
    const ahead = winChance(squad(11, eleven(1, 1)), squad(0, eleven(101, 2)), g, (el) => (el < 100 ? 4 : 4));
    expect(better.home).toBeGreaterThan(0.5);
    expect(better.home).toBeLessThan(ahead.home);
  });

  it("ignores bench players who don't count, and counts part of a game in progress", () => {
    const g = gw([fixture(1, 1, 2, { started: true, minutes: 45 })]);
    const o = outlook(squad(0, [player(1, 1, "playing"), player(2, 2, "to-play", false)]), g, () => 6);
    expect(o.left).toBe(1);
    // Half the game left, appearance points already in: (6 - 2) / 2.
    expect(o.mean).toBeCloseTo(2, 6);
  });
});

describe("teammates", () => {
  const g = gw([fixture(1, 1, 2), fixture(2, 3, 4), fixture(3, 5, 6)]);
  const def = (el: number, team: number) => player(el, team, "to-play", true, "DEF");

  it("widens the spread when one side's defenders share a club", () => {
    const stacked = outlook(squad(0, [def(1, 1), def(2, 1), def(3, 1)]), g, () => 4);
    const spreadOut = outlook(squad(0, [def(1, 1), def(2, 3), def(3, 5)]), g, () => 4);
    expect(stacked.mean).toBeCloseTo(spreadOut.mean, 6);
    expect(stacked.variance).toBeGreaterThan(spreadOut.variance * 1.8);
  });

  it("is less sure when the leader has a back line that could all blank together", () => {
    const behind = squad(20, [player(9, 4, "played")]);
    const stacked = winChance(squad(20, [def(1, 1), def(2, 1), def(3, 1)]), behind, g, () => 4);
    const spreadOut = winChance(squad(20, [def(1, 1), def(2, 3), def(3, 5)]), behind, g, () => 4);
    expect(stacked.home).toBeLessThan(spreadOut.home);
  });

  it("cancels out when both sides own defenders from the same club", () => {
    const home = squad(20, [def(1, 1)]);
    const shared = winChance(home, squad(20, [def(2, 1)]), g, () => 4);
    const apart = winChance(home, squad(20, [def(2, 3)]), g, () => 4);
    // Same mean, so both even; a shared club makes the draw likelier.
    expect(shared.draw).toBeGreaterThan(apart.draw);
  });
});

describe("usualPoints", () => {
  it("blends half and half with FPL's forecast and splits it over a double", () => {
    const f = usualPoints(() => 4, () => 8, () => 1);
    expect(f(1)).toBeCloseTo(6, 6);
    const dgw = usualPoints(() => 4, () => 8, () => 2);
    expect(dgw(1)).toBeCloseTo(4, 6);
  });

  it("falls back to our own number without one", () => {
    expect(usualPoints(() => 4, () => null, () => 1)(1)).toBe(4);
  });
});

describe("asPercents", () => {
  it("adds up to 100", () => {
    const p = asPercents({ home: 0.333, draw: 0.333, away: 0.334 });
    expect(p.home + p.draw + p.away).toBe(100);
  });
});
