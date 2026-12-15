import { describe, expect, it } from "vitest";
import { nextJob, ownershipChanges, runArchive, statusKey, type JobState } from "./archive";

const HOUR = 3_600_000;
const now = Date.parse("2026-12-15T12:00:00Z");
const game = { current_event: 16, current_event_finished: false, next_event: 17 };
const fresh = (o: Partial<JobState> = {}): JobState => ({ done: {}, archived: [], historyCursor: null, ...o });
const allDone = { status: now, players: now, fixtures: now, entries: now, history: now, "last-season": now };

describe("nextJob", () => {
  it("starts with injury news, then the daily copies", () => {
    expect(nextJob(now, game, fresh())?.job).toBe("status");
    expect(nextJob(now, game, fresh({ done: { status: now } }))?.job).toBe("players");
  });

  it("catches up finished gameweeks in order, but not the one being played", () => {
    const s = fresh({ done: allDone, archived: [1, 2, 4] });
    expect(nextJob(now, game, s)).toEqual({ job: "gameweek", event: 3 });
    const all = fresh({ done: allDone, archived: Array.from({ length: 15 }, (_, i) => i + 1) });
    expect(nextJob(now, game, all)).toBeNull();
    expect(nextJob(now, { ...game, current_event_finished: true }, all)).toEqual({ job: "gameweek", event: 16 });
  });

  it("keeps going with a history crawl in progress, and repeats news hourly", () => {
    expect(nextJob(now, game, fresh({ done: allDone, archived: Array.from({ length: 15 }, (_, i) => i + 1), historyCursor: 300 }))?.job).toBe("history");
    expect(nextJob(now + HOUR, game, fresh({ done: allDone }))?.job).toBe("status");
  });
});

describe("ownershipChanges", () => {
  it("records new owners and players released, not unchanged ones", () => {
    const before = new Map<number, number | null>([
      [1, 100],
      [2, 200],
    ]);
    const now = [
      { element: 1, owner: 100 },
      { element: 2, owner: null },
      { element: 3, owner: 300 },
      { element: 4, owner: null },
    ];
    expect(ownershipChanges(before, now)).toEqual([
      [2, null],
      [3, 300],
    ]);
  });
});

describe("statusKey", () => {
  it("changes when the news or chance changes", () => {
    const p = { status: "d", news: "Knock", chance_of_playing_this_round: 75, chance_of_playing_next_round: 75, news_added: null };
    expect(statusKey(p)).not.toBe(statusKey({ ...p, chance_of_playing_next_round: 50 }));
  });
});

describe("runArchive", () => {
  it("does nothing without a database", async () => {
    expect(await runArchive({ LEAGUE_ID: "634" })).toBe("no database connected");
  });
});
