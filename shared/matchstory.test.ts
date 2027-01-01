import { describe, expect, it } from "vitest";
import bootstrap from "../fixtures/bootstrap-static.json";
import live5 from "../fixtures/event-5-live.json";
import gw5Picks from "../fixtures/gw5-picks.json";
import leagueJson from "../fixtures/league-634-details.json";
import { trimPlayers } from "../worker/index";
import { liveMatches, liveTable, toLiveGameweek, type LivePicks, type LivePlayer, type LiveSquad, type PlayerInfo, type RawLiveResponse } from "./live";
import { afterFacts, beforeFacts, chanceBefore, duringFacts, type Fact, type StoryNames } from "./matchstory";
import { managerLabels } from "./standings";
import type { LeagueDetails, PlayersPayload } from "./types";

const league = leagueJson as unknown as LeagueDetails;
const { players, rules } = JSON.parse(trimPlayers(JSON.stringify(bootstrap))) as PlayersPayload;
const info = new Map<number, PlayerInfo>(players.map((p) => [p.id, { position: p.position, teamId: p.teamId }]));
const gw = toLiveGameweek(5, live5 as unknown as RawLiveResponse, gw5Picks as unknown as Record<number, LivePicks>);
const matches = liveMatches(league, gw, info, rules);
const labels = managerLabels(league.league_entries);
const byId = new Map(players.map((p) => [p.id, p.name]));
const names: StoryNames = { manager: (id) => labels.get(id) ?? "?", player: (el) => byId.get(el) ?? "?" };
const say = (facts: Fact[], label: string) => facts.find((f) => f.label === label)?.text;
const m = matches.find((x) => x.home!.score > x.away!.score)!;
const [home, away] = [names.manager(m.homeEntry), names.manager(m.awayEntry)];

describe("before a gameweek", () => {
  const level = { GKP: [4, 4], DEF: [10, 10], MID: [10, 10], FWD: [5, 5] } as Record<"GKP" | "DEF" | "MID" | "FWD", [number, number]>;
  const input = { league, event: 6, home: m.homeEntry, away: m.awayEntry, positions: level };

  it("says how they did last time, whoever was at home", () => {
    const want = `${home} won ${m.home!.score}-${m.away!.score} in gameweek 5`;
    expect(say(beforeFacts(input, names), "Last met")).toBe(want);
    expect(say(beforeFacts({ ...input, home: m.awayEntry, away: m.homeEntry }, names), "Last met")).toBe(want);
  });

  it("only looks back from the gameweek it's about", () => {
    expect(say(beforeFacts({ ...input, event: 5 }, names), "Last met")).toBe("First meeting this season");
  });

  it("names the biggest gap by position, and the best one the other way", () => {
    const facts = beforeFacts({ ...input, positions: { ...level, MID: [16, 9], DEF: [10, 12] } }, names);
    expect(say(facts, "Biggest edge")).toBe(`${home} in midfield, by 7.0`);
    expect(say(facts, "The other way")).toBe(`${away} in defence, by 2.0`);
    expect(say(beforeFacts(input, names), "Biggest edge")).toBeUndefined();
  });
});

describe("during a gameweek", () => {
  it("has nothing left to add once everyone's played, and counts who's next when they haven't", () => {
    const done = duringFacts(m.home!, m.away!, gw, () => 4, (iso) => iso, names);
    const course = (f: Fact[]) => f.find((x) => x.label === "On course for")?.values;
    expect(course(done)).toEqual([String(m.home!.score), String(m.away!.score)]);
    expect(say(done, "Next up")).toBeUndefined();

    const first = m.home!.players.find((p) => p.counts)!;
    const fixtures = gw.fixtures.map((f) => (f.teamH === first.teamId || f.teamA === first.teamId ? { ...f, started: false, finished: false, finishedProvisional: false, minutes: 0, kickoff: "2026-09-19T14:00:00Z" } : f));
    const waiting = (s: LiveSquad): LiveSquad => ({ ...s, players: s.players.map((p) => (fixtures.some((f) => !f.started && (f.teamH === p.teamId || f.teamA === p.teamId)) ? { ...p, status: "to-play" } : p)) });
    const facts = duringFacts(waiting(m.home!), waiting(m.away!), { ...gw, fixtures }, () => 4, () => "Sat 15:00", names);
    expect(say(facts, "Next up")).toMatch(/^Sat 15:00: /);
    expect(say(facts, "Next up")).toContain(home);
    expect(course(facts)).not.toEqual(course(done));
  });
});

describe("after a gameweek", () => {
  const base = { league, event: 5, home: m.home!, away: m.away!, rules, table: liveTable(league, 5, matches) };

  it("calls it an upset only when the winner wasn't fancied", () => {
    const chance = (h: number) => say(afterFacts({ ...base, before: { home: h, draw: 0, away: 1 - h } }, names), "Upset");
    expect(chance(0.3)).toBe(`${home} had a 30% chance at the deadline`);
    expect(chance(0.6)).toBeUndefined();
  });

  it("mentions the bench only when a better XI would have won it", () => {
    for (const x of matches.filter((y) => y.home!.score !== y.away!.score)) {
      const [w, l] = x.home!.score > x.away!.score ? [x.home!, x.away!] : [x.away!, x.home!];
      const regret = say(afterFacts({ ...base, home: x.home!, away: x.away! }, names), "Bench regret");
      // Everyone on the bench scoring isn't enough to win: it can't be a regret.
      if (l.score + l.benchPoints <= w.score) expect(regret).toBeUndefined();
    }
    const bench = m.away!.players.find((p) => !p.counts && p.position !== "GKP")!;
    const rich = { ...m.away!, players: m.away!.players.map((p): LivePlayer => (p === bench ? { ...p, points: 60 } : p)) };
    expect(say(afterFacts({ ...base, away: rich }, names), "Bench regret")).toMatch(new RegExp(`^${away}'s best XI would have won it, `));
  });

  it("names the highest scorer, and the one who fell furthest short on the losing side", () => {
    const counted = [...m.home!.players, ...m.away!.players].filter((p) => p.counts);
    const facts = afterFacts({ ...base, xp: () => 5 }, names);
    expect(say(facts, "Star")).toContain(`${Math.max(...counted.map((p) => p.points))} pts`);
    expect(say(facts, "Let-down")).toContain(`(${away})`);
  });
});

describe("the chance before kick-off", () => {
  it("ignores the score and what's been played", () => {
    const c = chanceBefore(m.home!, m.away!, gw, () => 4);
    expect(c.home + c.draw + c.away).toBeCloseTo(1);
    expect(c.home).toBeGreaterThan(0.2);
    expect(c.home).toBeLessThan(0.8);
  });
});
