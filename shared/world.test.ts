import { describe, expect, it } from "vitest";
import { addHistory, beats, leagueFrom, missingWeeks, picksFrom, quantiles, worldStats, type RawDetails, type WorldLeague } from "./world";

const h2h: RawDetails = {
  league: { id: 7, scoring: "h", trades: "y", transaction_mode: "waivers", start_event: 1, stop_event: 38, drafts: [{ draft_completed: "2026-08-10T00:00:00Z" }] },
  league_entries: [
    { id: 11, entry_id: 101 },
    { id: 12, entry_id: 102 },
  ],
  matches: [
    { event: 1, finished: true, league_entry_1: 11, league_entry_1_points: 50, league_entry_2: 12, league_entry_2_points: 30 },
    { event: 2, finished: true, league_entry_1: 12, league_entry_1_points: 61, league_entry_2: 11, league_entry_2_points: 40 },
    { event: 3, finished: false, league_entry_1: 11, league_entry_1_points: 0, league_entry_2: 12, league_entry_2_points: 0 },
  ],
};

describe("leagueFrom", () => {
  it("reads every finished week of a head to head league, and its biggest wins", () => {
    const l = leagueFrom(h2h, null, { event: 3, finished: false })!;
    expect(l.e).toEqual([101, 102]);
    expect(l.w).toEqual({ 1: [50, 30], 2: [40, 61] });
    expect(l.big?.[0]).toEqual([21, 2, 102, 101]);
  });

  it("skips leagues that never drafted or have one team", () => {
    expect(leagueFrom({ ...h2h, league: { ...h2h.league, drafts: [{ draft_completed: null }] } }, null, { event: 3, finished: false })).toBeNull();
    expect(leagueFrom({ ...h2h, league_entries: [h2h.league_entries[0]] }, null, { event: 3, finished: false })).toBeNull();
  });

  it("builds a classic league week by week, keeping earlier weeks", () => {
    const classic: RawDetails = {
      ...h2h,
      league: { ...h2h.league, scoring: "c" },
      matches: [],
      standings: [
        { league_entry: 11, event_total: 44 },
        { league_entry: 12, event_total: 52 },
      ],
    };
    const prev: WorldLeague = { id: 7, s: "c", t: "y", start: 1, e: [102, 101], w: { 1: [33, 22] } };
    const l = leagueFrom(classic, prev, { event: 2, finished: true })!;
    expect(l.w).toEqual({ 1: [22, 33], 2: [44, 52] });
    expect(missingWeeks(l, 3)).toEqual([3]);
    addHistory(l, 101, [{ event: 3, points: 70 }]);
    expect(l.w[3]).toEqual([70, null]);
  });
});

describe("picksFrom", () => {
  it("orders picks and points each at its manager", () => {
    const l = leagueFrom(h2h, null, { event: 3, finished: false })!;
    expect(
      picksFrom(
        [
          { index: 2, entry: 102, element: 9, was_auto: true },
          { index: 1, entry: 101, element: 5, was_auto: false },
        ],
        l,
      ),
    ).toEqual([
      [5, 0, 0],
      [9, 1, 1],
    ]);
  });
});

describe("worldStats", () => {
  it("counts scores, draft positions, trades and pick-ups", () => {
    const l = leagueFrom(h2h, null, { event: 3, finished: false })!;
    const s = worldStats({
      leagues: [l],
      picks: new Map([
        [
          7,
          [
            [5, 0, 0],
            [9, 1, 0],
            [8, 1, 0],
            [6, 0, 0],
          ],
        ],
      ]),
      trades: new Map([[7, [[1, 2, "p", 101, 102, [[5, 9]]]]]]),
      moves: new Map([[7, [[2, "w", "a", 101, 3, 6], [2, "w", "di", 102, 3, 8]]]]),
      lastFinished: 2,
      checkedIds: 10,
      inactive: 3,
    });
    expect(s.counts.managers).toBe(2);
    expect(s.scores[1]).toEqual({ 50: 1, 30: 1 });
    expect(s.season).toEqual({ 90: 1, 91: 1 });
    expect(s.adp[8]).toEqual([1, 3, 2, 3]);
    expect(s.market[5][0]).toBe(1);
    expect(s.market[5][1][0]).toEqual([2, [], [9]]);
    expect(s.hot[2].in).toEqual([[3, 1]]);
    expect(s.records.weeks[0]).toEqual([61, 2, 7, 102]);
    expect(s.records.margins[0][0]).toBe(21);
    expect(s.profiles.tradesPerManager).toHaveLength(101);
  });
});

describe("helpers", () => {
  it("quantiles and beats", () => {
    expect(quantiles([1, 2, 3])[50]).toBe(2);
    expect(beats({ 40: 2, 50: 1, 60: 1 }, 50)).toEqual({ below: 2, level: 1, total: 4 });
  });
});
