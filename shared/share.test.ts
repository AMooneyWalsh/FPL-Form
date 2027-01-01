import { describe, expect, it } from "vitest";
import bootstrap from "../fixtures/bootstrap-static.json";
import live5 from "../fixtures/event-5-live.json";
import gameweeksJson from "../fixtures/gameweeks.json";
import gw5Picks from "../fixtures/gw5-picks.json";
import leagueJson from "../fixtures/league-634-details.json";
import tradesJson from "../fixtures/trades.json";
import transactionsJson from "../fixtures/transactions.json";
import { trimPlayers } from "../worker/index";
import type { Gameweek } from "./gameweek";
import { liveMatches, toLiveGameweek, type LivePicks, type LiveSquad, type PlayerInfo, type RawLiveResponse } from "./live";
import { Seasons, tradeVerdicts } from "./moves";
import { matchCard, pitchKey, pitchState, predictionCard, roundCard, slug, tradeCard, trimToWidth, wrapToWidth, type BattleBlock, type FactsBlock, type PitchBlock, type ScoreboardBlock, type ShareNames, type SquadsBlock, type VersusBlock } from "./share";
import type { Prediction } from "./predict";
import { managerLabels } from "./standings";
import type { LeagueDetails, PlayersPayload, Trade, Transaction } from "./types";

const league = leagueJson as unknown as LeagueDetails;
const { players, rules } = JSON.parse(trimPlayers(JSON.stringify(bootstrap))) as PlayersPayload;
const info = new Map<number, PlayerInfo>(players.map((p) => [p.id, { position: p.position, teamId: p.teamId }]));
const gw = toLiveGameweek(5, live5 as unknown as RawLiveResponse, gw5Picks as unknown as Record<number, LivePicks>);
const matches = liveMatches(league, gw, info, rules);
const names: ShareNames = {
  league: league.league.name,
  managers: managerLabels(league.league_entries),
  teams: new Map(league.league_entries.map((e) => [e.entry_id, e.entry_name])),
  players: new Map(players.map((p) => [p.id, p.name])),
};
const versus = (blocks: unknown[]) => blocks.find((b) => (b as VersusBlock).kind === "versus") as VersusBlock;

const board = (blocks: unknown[]) => blocks.find((b) => (b as ScoreboardBlock).kind === "scoreboard") as ScoreboardBlock;
const squadsOf = (blocks: unknown[]) => blocks.filter((b) => (b as SquadsBlock).kind === "squads") as SquadsBlock[];
const kinds = (blocks: { kind: string }[]) => blocks.map((b) => b.kind);
const facts = [1, 2, 3, 4, 5].map((n) => ({ label: `Fact ${n}`, text: "x" }));

describe("match result card (GW5)", () => {
  it("shows both scores and says who won, by how much", () => {
    for (const m of matches) {
      const card = matchCard(m, 5, "final", names);
      const b = board(card.blocks);
      const [h, a] = [m.home!.score, m.away!.score];
      expect(card.title).toBe("Gameweek 5");
      expect(card.tag?.text).toBe("Final");
      expect(b.sides.map((s) => s.name)).toEqual([names.managers.get(m.homeEntry), names.managers.get(m.awayEntry)]);
      expect(b.sides[1].team).toBe(names.teams.get(m.awayEntry));
      expect(b.sides.map((s) => s.score)).toEqual([String(h), String(a)]);
      expect(b.leader).toBe(h === a ? null : h > a ? 0 : 1);
      expect(b.summary).toBe(h === a ? "A draw" : `${names.managers.get(h > a ? m.homeEntry : m.awayEntry)} won by ${Math.abs(h - a)}`);
    }
  });

  it("gives the phone picture the five best scorers from the XI that counted", () => {
    for (const m of matches) {
      const [s] = squadsOf(matchCard(m, 5, "final", names).blocks);
      expect(s.title).toBe("Top scorers");
      const best = m.home!.players.filter((p) => p.counts).map((p) => p.points).sort((a, b) => b - a).slice(0, 5);
      expect(s.sides[0].map((r) => Number(r.value))).toEqual(best);
      expect(s.sides[0].every((r) => r.name !== "Someone")).toBe(true);
    }
  });

  it("adds up each position, and they make the score", () => {
    for (const m of matches) {
      const battle = matchCard(m, 5, "final", names).blocks.find((b) => b.kind === "battle") as BattleBlock;
      expect([0, 1].map((i) => battle.rows.reduce((n, r) => n + r.values[i], 0))).toEqual([m.home!.score, m.away!.score]);
    }
  });

  it("lists both whole squads when full, bench apart, in team order", () => {
    const m = matches[0];
    const [s] = squadsOf(matchCard(m, 5, "final", names, { view: "full" }).blocks);
    expect([s.sides[0].length, s.bench![0].length]).toEqual([11, 4]);
    const keeper = m.home!.players.find((p) => p.counts && p.position === "GKP")!;
    expect(s.sides[0][0].name).toBe(names.players.get(keeper.element));
  });

  it("puts both XIs on a pitch, keeper first", () => {
    const card = matchCard(matches[0], 5, "final", names, { view: "pitch" });
    const pitch = card.blocks.find((b) => b.kind === "pitch") as PitchBlock;
    for (const side of pitch.sides) {
      expect(side).toHaveLength(4);
      expect(side[0]).toHaveLength(1);
      expect(side.flat()).toHaveLength(11);
    }
    expect(card.file).toMatch(/-pitch$/);
  });

  it("changes what it shows while it's live: who's left, then who's done", () => {
    const m = matches.find((x) => x.home!.score !== x.away!.score)!;
    const half = (s: LiveSquad): LiveSquad => ({
      ...s,
      toPlay: 2,
      players: s.players.map((p) => (p.slot <= 2 ? { ...p, status: "to-play", points: 0 } : p.slot === 3 ? { ...p, status: "playing" } : p)),
    });
    const card = matchCard({ ...m, home: half(m.home!), away: half(m.away!) }, 5, "live", names, { facts, chance: { home: 0.6, draw: 0.1, away: 0.3 } });
    expect(card.tag).toEqual({ text: "Live", tone: "live" });
    const [lead, back] = (m.home!.score > m.away!.score ? [m.homeEntry, m.awayEntry] : [m.awayEntry, m.homeEntry]).map((e) => names.managers.get(e));
    expect(board(card.blocks).summary).toBe(m.home!.score > m.away!.score ? `${lead} leads by ${m.home!.score - m.away!.score}` : `${lead} leads, but ${back} is favourite`);
    expect(board(card.blocks).sides[0].note).toBe("1 playing, 2 to play");
    expect(board(card.blocks).chance).toEqual({ home: 60, draw: 10, away: 30 });
    const [on, left, done] = squadsOf(card.blocks);
    expect([on.title, left.title, done.title]).toEqual(["On now", "Still to play", "Done"]);
    expect(on.sides[0].map((p) => p.state)).toEqual(["playing"]);
    expect(left.sides[0]).toHaveLength(2);
    expect(card.caption).toMatch(/^Gameweek 5, live: .*Still to play: /);
  });

  it("names everyone still to play: the next five with kick-off times, then the rest", () => {
    const m = matches[0];
    const wait = (s: LiveSquad): LiveSquad => ({ ...s, toPlay: 11, players: s.players.map((p) => ({ ...p, status: "to-play", points: 0 })) });
    const card = matchCard({ ...m, home: wait(m.home!), away: wait(m.away!) }, 5, "live", names, { nextGame: (p) => ({ at: `2026-09-19T${30 - p.slot}`, text: "Sat 15:00 v CHE" }) });
    const [left] = squadsOf(card.blocks);
    const all = m.home!.players.filter((p) => p.counts).sort((a, b) => b.slot - a.slot).map((p) => names.players.get(p.element)!);
    expect(left.sides[0].map((p) => p.name)).toEqual(all.slice(0, 5));
    expect(left.sides[0][0].note).toBe("Sat 15:00 v CHE");
    for (const name of all.slice(5)) expect(left.more![0]).toContain(name);
  });

  it("keeps four facts for a phone and all of them when full", () => {
    const count = (view: "phone" | "full") => (matchCard(matches[0], 5, "final", names, { view, facts }).blocks.find((b) => b.kind === "facts") as FactsBlock).facts.length;
    expect([count("phone"), count("full")]).toEqual([4, 5]);
    expect(kinds(matchCard(matches[0], 5, "final", names).blocks)).not.toContain("facts");
  });

  it("puts expected points next to the real ones, and adds up the XI that was picked", () => {
    const m = matches[0];
    const b = matchCard(m, 5, "final", names, { view: "full", xp: () => 2 }).blocks;
    expect(board(b).xp).toEqual(["22.0", "22.0"]);
    expect(squadsOf(b)[0].sides[0].every((p) => p.xp === "2.0")).toBe(true);
  });

  it("names the winner in the caption and makes a tidy file name", () => {
    const m = matches.find((x) => x.home!.score > x.away!.score)!;
    const card = matchCard(m, 5, "final", names);
    const [home, away] = [names.managers.get(m.homeEntry), names.managers.get(m.awayEntry)];
    expect(card.caption).toBe(`${home} beat ${away} ${m.home!.score}-${m.away!.score} in gameweek 5.`);
    expect(card.file).toMatch(/^gw5-[a-z0-9-]+-v-[a-z0-9-]+$/);
  });
});

describe("what a points box means", () => {
  it("has one look for each: on now, done, still to come, on the bench, didn't play", () => {
    expect((["playing", "played", "to-play", "on-bench", "did-not-play"] as const).map(pitchState)).toEqual(["playing", "played", "waiting", "bench", "off"]);
  });

  it("only explains the ones on show", () => {
    expect(pitchKey(["played", undefined, "playing", "played"])).toEqual(["playing", "played"]);
  });
});

describe("prediction card", () => {
  const [a, b] = league.league_entries.map((e) => e.entry_id);
  const xi = (from: number) => players.slice(from, from + 11).map((p, i) => ({ element: p.id, points: i / 2 }));
  const p: Prediction = { home: 51.9, away: 49, winner: "home", chance: { home: 0.54, draw: 0.02, away: 0.44 }, homeXi: xi(0), awayXi: xi(20) };
  const m = { homeEntry: a, awayEntry: b };

  it("shows the predicted score, the winner and the chances", () => {
    const card = predictionCard(m, 6, p, names, { subtitle: "First kick-off Sat" });
    const s = board(card.blocks);
    expect(card.subtitle).toBe("First kick-off Sat");
    expect(s.sides.map((x) => x.score)).toEqual(["51.9", "49.0"]);
    expect(s.leader).toBe(0);
    expect(s.summary).toBe(`${names.managers.get(a)} to win by 2.9`);
    expect(s.chance).toEqual({ home: 54, draw: 2, away: 44 });
    const [watch] = squadsOf(card.blocks);
    expect(watch).toMatchObject({ title: "Ones to watch", predicted: true });
    expect(watch.sides[0].map((r) => r.value)).toEqual(["5.0", "4.5", "4.0", "3.5", "3.0"]);
    expect(card.caption).toBe(`Gameweek 6: ${names.managers.get(a)} 54% to beat ${names.managers.get(b)}. Predicted ${names.managers.get(a)} 51.9-49.0 ${names.managers.get(b)}.`);
  });

  it("lists the whole XI when full", () => {
    const [s] = squadsOf(predictionCard(m, 6, p, names, { view: "full" }).blocks);
    expect(s.sides[0].map((r) => r.name)).toEqual(p.homeXi.map((x) => names.players.get(x.element)));
    expect(s.bench).toBeUndefined();
  });

  it("picks nobody when they're level", () => {
    const s = board(predictionCard(m, 6, { ...p, away: 51.9, winner: null }, names).blocks);
    expect([s.summary, s.leader]).toEqual(["Too close to call", null]);
  });
});

describe("whole gameweek card", () => {
  const rows = [{ names: ["Ben", "Ross"] as [string, string], scores: ["51", "23"] as [string, string], leader: 0 as const }];
  it("is called what it is at that point", () => {
    const title = (moment: "before" | "during" | "after") => roundCard(5, moment, true, rows, [], "League").title;
    expect([title("before"), title("during"), title("after")]).toEqual(["Gameweek 5 predictions", "Gameweek 5 scores", "Gameweek 5 results"]);
    expect(roundCard(5, "after", true, rows, [], "League")).toMatchObject({ caption: "Gameweek 5 results: Ben 51-23 Ross.", file: "gw5-results", tag: { text: "Final" } });
  });
});

describe("trade verdict card (league 634)", () => {
  const verdicts = tradeVerdicts(
    tradesJson.trades as Trade[],
    new Seasons(gameweeksJson as unknown as Gameweek[]),
    transactionsJson.transactions as Transaction[],
  );

  it("puts the verdict in the title and each side's points on its panel", () => {
    const v = verdicts.find((x) => !x.pending && x.winner !== null)!;
    const card = tradeCard(v, names);
    const [offerer, receiver] = versus(card.blocks).sides;
    expect(card.title).toBe(`${names.managers.get(v.winner!)} +${v.margin}`);
    expect(card.subtitle).toContain(`gameweek ${v.event}`);
    expect(offerer.big).toBe(String(Math.round(v.offerer.total)));
    expect(offerer.rows).toHaveLength(v.offerer.received.length);
    expect(receiver.rows.map((r) => r.value)).toEqual(v.receiver.received.map((p) => String(Math.round(p.value))));
    expect((v.winner === v.offerer.entryId ? offerer : receiver).highlight).toBe(true);
    expect(card.caption).toContain(`${names.managers.get(v.winner!)} +${v.margin} so far.`);
  });

  it("calls a trade nobody has played since too early, with no numbers", () => {
    const card = tradeCard({ ...verdicts[0], pending: true }, names);
    const sides = versus(card.blocks).sides;
    expect(card.title).toBe("Too early to call");
    expect(sides.every((s) => s.big === undefined && !s.highlight && s.rows.every((r) => r.value === undefined))).toBe(true);
    expect(card.caption).toMatch(/trade: too early to call\.$/);
  });

  it("says level when nobody's ahead", () => {
    const card = tradeCard({ ...verdicts[0], pending: false, winner: null, margin: 0 }, names);
    expect(card.title).toBe("Level so far");
    expect(versus(card.blocks).sides.some((s) => s.highlight)).toBe(false);
  });
});

describe("text that fits", () => {
  const chars = (s: string) => [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)].length;

  it("leaves text that fits alone and cuts the rest short with an ellipsis", () => {
    expect(trimToWidth("Adam", 10, chars)).toBe("Adam");
    expect(trimToWidth("Oogaboogawooga", 8, chars)).toBe("Oogaboo…");
    // No space before the "…".
    expect(trimToWidth("Big Ange FC", 5, chars)).toBe("Big…");
  });

  it("never splits an emoji or an accented letter", () => {
    expect(trimToWidth("ab👍🏽cdef", 4, chars)).toBe("ab👍🏽…");
    expect(trimToWidth("Ødegaard's XI", 4, chars)).toBe("Øde…");
  });

  it("wraps onto lines and cuts the last one short when there are too many", () => {
    expect(wrapToWidth("one two three", 9, chars)).toEqual(["one two", "three"]);
    expect(wrapToWidth("one two three four five", 9, chars, 2)).toEqual(["one two", "three fo…"]);
  });

  it("makes file names from anything", () => {
    expect(slug("gw7 Ruairi M v Gyök Hate Watch!")).toBe("gw7-ruairi-m-v-gyok-hate-watch");
    expect(slug("🎉")).toBe("drafty-in-here");
  });
});

