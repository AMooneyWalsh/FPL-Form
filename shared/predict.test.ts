import { describe, expect, it } from "vitest";
import type { LiveGameweek } from "./live";
import { liveExpected, atDeadline, expectedPerGame, explainPoints, fixtureFactor, forecastPoints, minutesShare, predictMatch, projectedSquad } from "./predict";
import type { Player, SquadRules } from "./types";

const rules = {
  play: 11,
  select: { GKP: 2, DEF: 5, MID: 5, FWD: 3 },
  minPlay: { GKP: 1, DEF: 3, MID: 2, FWD: 1 },
  maxPlay: { GKP: 1, DEF: 5, MID: 5, FWD: 3 },
} as SquadRules;

const SHAPE: Player["position"][] = ["GKP", "GKP", "DEF", "DEF", "DEF", "DEF", "DEF", "MID", "MID", "MID", "MID", "MID", "FWD", "FWD", "FWD"];
/** Fifteen players who each average `avg`, all at one club. */
const squad = (from: number, teamId: number, avg: number, change: (p: Player, i: number) => Partial<Player> = () => ({})): Player[] =>
  SHAPE.map((position, i) => {
    const p = { id: from + i, code: 1000 + from + i, teamId, position, pointsPerGame: avg, form: avg, status: "a", chanceNext: null } as Player;
    return { ...p, ...change(p, i) };
  });

const match = (id: number, teamH: number, teamA: number) => ({ id, teamH, teamA, started: false, finished: false, finishedProvisional: false, minutes: 0 });
const gw = (...fixtures: ReturnType<typeof match>[]) => ({ event: 19, fixtures }) as unknown as LiveGameweek;
const mapOf = (...lists: Player[][]) => new Map(lists.flat().map((p) => [p.id, p]));
const run = (a: Player[], b: Player[], g: LiveGameweek) => {
  const expected = expectedPerGame(mapOf(a, b), g, null, null);
  return predictMatch(projectedSquad(a, g, rules, expected), projectedSquad(b, g, rules, expected), g, expected);
};

describe("predictMatch", () => {
  const one = gw(match(1, 1, 2));

  it("backs the side with more expected points, over eleven players", () => {
    const p = run(squad(1, 1, 5), squad(101, 2, 4), one);
    expect(p).toMatchObject({ home: 55, away: 44, winner: "home" });
    expect(p.chance.home).toBeGreaterThan(p.chance.away);
  });

  it("has no winner when they're level", () => {
    expect(run(squad(1, 1, 4), squad(101, 2, 4), one).winner).toBeNull();
  });

  it("leaves out injured players and scales doubts", () => {
    // Both keepers: one out, one 50%. The bench covers a missing midfielder.
    const hurt = squad(1, 1, 4, (_, i) => (i === 0 || i === 7 ? { status: "i", chanceNext: 0 } : i === 1 ? { status: "d", chanceNext: 50 } : {}));
    expect(run(hurt, squad(101, 2, 4), one)).toMatchObject({ home: 42, away: 44, winner: "away" });
  });

  it("counts a double gameweek twice and a blank as nothing", () => {
    expect(run(squad(1, 1, 4), squad(101, 9, 4), gw(match(1, 1, 2), match(2, 3, 1)))).toMatchObject({ home: 88, away: 0 });
  });
});

describe("minutes and fixtures", () => {
  const [p] = squad(1, 1, 4);
  const g = gw(match(1, 1, 2));
  const outlook = { event: 19, minutes: { "1": 225 }, games: { "1": 5 }, difficulty: { "1": [2, 4] as [number, number], "2": [5, 3] as [number, number] } };

  it("takes off up to half for minutes, and 10% a step for difficulty", () => {
    expect(minutesShare(p, outlook)).toBe(0.5);
    // 4 points x 0.75 for half the minutes x 1.1 for an easy home game.
    expect(expectedPerGame(mapOf([p]), g, null, outlook)(1)).toBeCloseTo(3.3, 6);
    // The other side of the same match is hard.
    expect(fixtureFactor({ ...p, teamId: 2 }, g, outlook)).toBeCloseTo(0.9, 6);
  });

  it("explains a player's points in steps that add up", () => {
    const why = explainPoints(p, mapOf([p]), g, null, outlook, (id) => `Club ${id}`);
    expect(why).toMatchObject({ usual: 4, fitness: 0, minutes: -1, fixture: 0.3, total: 3.3, share: 0.5 });
    expect(why.games).toMatchObject([{ opponent: "Club 2", home: true, difficulty: 2 }]);
    for (let form = 0; form < 9; form += 0.37) {
      for (const chanceNext of [null, 25, 75]) {
        const q = { ...p, form, chanceNext };
        const w = explainPoints(q, mapOf([q]), g, null, outlook, String);
        expect(w.usual + w.fitness + w.minutes + w.fixture).toBeCloseTo(w.total, 6);
        expect(w.total).toBeCloseTo(expectedPerGame(mapOf([q]), g, null, outlook)(1), 0);
      }
    }
  });

  it("gives an injured player nothing, even when FPL's forecast hasn't caught up", () => {
    const hurt = { ...p, status: "i", chanceNext: 0 };
    const late = { event: 19, points: { [hurt.code!]: 5 } };
    expect(expectedPerGame(mapOf([hurt]), g, late, outlook)(1)).toBe(0);
    expect(explainPoints(hurt, mapOf([hurt]), g, late, outlook, String)).toMatchObject({ usual: 4, fitness: -4, minutes: 0, fixture: 0, total: 0 });
  });

  it("averages a double's two matches", () => {
    expect(fixtureFactor(p, gw(match(1, 1, 2), match(2, 1, 3)), outlook)).toBeCloseTo((1.1 + 0.8) / 2, 6);
  });

  it("changes nothing without the data, or with another gameweek's", () => {
    expect(expectedPerGame(mapOf([p]), g, null, null)(1)).toBe(4);
    expect(expectedPerGame(mapOf([p]), g, null, { ...outlook, event: 18 })(1)).toBe(4);
    expect(minutesShare(p, { ...outlook, games: {} })).toBe(1);
  });
});

describe("forecastPoints", () => {
  const f = { event: 18, points: { "1": 2 }, next: { event: 19, points: { "1": 3 } } };
  it("picks the gameweek asked for, and nothing further ahead", () => {
    expect(forecastPoints(f, 18)).toEqual({ "1": 2 });
    expect(forecastPoints(f, 19)).toEqual({ "1": 3 });
    expect(forecastPoints(f, 20)).toBeNull();
    expect(forecastPoints({ event: 18, points: {} }, 19)).toBeNull();
  });
});

describe("atDeadline", () => {
  it("uses the saved numbers, not today's", () => {
    const [a, b, late] = squad(1, 1, 9);
    const snap = { event: 19, rebuilt: false, players: { "1": [4, 4, null], "2": [4, 4, 0] } as Record<string, [number, number, number | null]>, forecast: { "1001": 4 } };
    // b is fit today but was ruled out then; `late` joined FPL after the deadline.
    const then = atDeadline(mapOf([a, b, late]), snap);
    const expected = expectedPerGame(then.players, gw(match(1, 1, 2)), then.forecast, null);
    expect([a, b, late].map((p) => expected(p.id))).toEqual([4, 0, 0]);
  });
});

describe("expected points while a gameweek is on", () => {
  it("keeps the deadline's numbers when form moves, and drops anyone ruled out since", () => {
    const now = new Map([
      [1, { id: 1, status: "a", chanceNext: null, form: 1 }],
      [2, { id: 2, status: "i", chanceNext: 0, form: 5 }],
    ]) as unknown as Parameters<typeof liveExpected>[1];
    const live = liveExpected(() => 7.3, now);
    expect([live(1), live(2)]).toEqual([7.3, 0]);
  });
});
