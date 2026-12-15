import { describe, expect, it } from "vitest";
import type { LiveFixture, LiveGameweek, LivePlayer, LiveSquad } from "./live";
import { asPercents, outlook, winChance } from "./winchance";

const fixture = (id: number, teamH: number, teamA: number, o: Partial<LiveFixture> = {}): LiveFixture =>
  ({ id, kickoff: null, started: false, finished: false, finishedProvisional: false, minutes: 0, teamH, teamA, scoreH: null, scoreA: null, bonusInPoints: false, bonusConfirmed: false, bps: [], events: {}, ...o }) as LiveFixture;

const player = (element: number, teamId: number, status: LivePlayer["status"], counts = true): LivePlayer =>
  ({ element, teamId, status, counts, points: 0 }) as LivePlayer;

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

  it("ignores bench players who don't count, and counts part of a game in progress", () => {
    const g = gw([fixture(1, 1, 2, { started: true, minutes: 45 })]);
    const o = outlook(squad(0, [player(1, 1, "playing"), player(2, 2, "to-play", false)]), g, () => 6);
    expect(o.left).toBe(1);
    // Half the game left, appearance points already in: (6 - 2) / 2.
    expect(o.mean).toBeCloseTo(2, 6);
  });
});

describe("asPercents", () => {
  it("adds up to 100", () => {
    const p = asPercents({ home: 0.333, draw: 0.333, away: 0.334 });
    expect(p.home + p.draw + p.away).toBe(100);
  });
});
