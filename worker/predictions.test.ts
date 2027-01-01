import { afterEach, describe, expect, it, vi } from "vitest";
import { forecastPart, playersPart, savePrediction, shouldSave } from "./predictions";

const el = (o: object) => ({ id: 1, code: 10, form: "2.5", points_per_game: "4.0", chance_of_playing_next_round: null, status: "a", ep_next: "3.1", ...o });

describe("shouldSave", () => {
  const kickoffs = ["2027-01-05T19:30:00Z", null, "2027-01-06T20:00:00Z"];
  const at = (iso: string) => shouldSave(Date.parse(iso), kickoffs);
  it("only in the six hours up to the deadline, 90 minutes before the first match", () => {
    expect(at("2027-01-05T11:59:00Z")).toBe(false);
    expect(at("2027-01-05T12:00:00Z")).toBe(true);
    expect(at("2027-01-05T17:59:00Z")).toBe(true);
    expect(at("2027-01-05T18:00:00Z")).toBe(false);
    expect(shouldSave(Date.now(), [null])).toBe(false);
  });
});

describe("what gets saved", () => {
  it("keeps form, average and fitness, with anyone injured or banned at 0", () => {
    const elements = [el({}), el({ id: 2, status: "d", chance_of_playing_next_round: 75 }), el({ id: 3, status: "s" })];
    expect(playersPart({ elements })).toEqual({ 1: [2.5, 4, null], 2: [2.5, 4, 75], 3: [2.5, 4, 0] });
    expect(forecastPart({ elements: [el({}), el({ code: 11, ep_next: "0.0" }), el({ code: 12, ep_next: null })] })).toEqual({ 10: 3.1 });
  });
});

describe("savePrediction", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("saves the two halves in turn, each time replacing the last copy", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      new Response(JSON.stringify(url.endsWith("/game") ? { next_event: 20 } : url.includes("fixtures") ? [{ kickoff_time: "2027-01-05T19:30:00Z" }] : { elements: [el({})] })),
    );
    const rows = new Map<string, { part: string; saved_at: string }>();
    const db = {
      prepare: (sql: string) => ({
        run: async () => {},
        bind: (...v: string[]) => ({
          all: async () => ({ results: [...rows.values()] }),
          run: async () => void (sql.startsWith("INSERT") && rows.set(v[2], { part: v[2], saved_at: v[3] })),
        }),
      }),
    } as unknown as D1Database;
    const run = (t: string) => savePrediction({ PREDICTIONS: db }, new Date(`2027-01-05T${t}:00Z`));
    expect(await run("17:25")).toContain("players");
    expect(await run("17:35")).toContain("forecast");
    expect(await run("17:45")).toContain("players");
    expect(await run("18:05")).toBe("not due");
    expect(await savePrediction({})).toBe("no database connected");
  });
});
