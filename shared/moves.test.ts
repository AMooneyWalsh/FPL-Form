import { describe, expect, it } from "vitest";
import choicesJson from "../fixtures/choices.json";
import gameweeksJson from "../fixtures/gameweeks.json";
import leagueJson from "../fixtures/league-634-details.json";
import tradesJson from "../fixtures/trades.json";
import transactionsJson from "../fixtures/transactions.json";
import type { Gameweek } from "./gameweek";
import {
  cancelReversals,
  passedThrough,
  playerJourney,
  Seasons,
  timelineStory,
  tradeLedger,
  tradeTimeline,
  tradeVerdicts,
  waiverBattles,
  waiverRecord,
  type TimelinePoint,
} from "./moves";
import type { DraftChoice, Trade, Transaction } from "./types";

const gameweeks = gameweeksJson as unknown as Gameweek[];
const trades = tradesJson.trades as Trade[];
const transactions = transactionsJson.transactions as Transaction[];
const draft = choicesJson.choices as DraftChoice[];
const entryIds = leagueJson.league_entries.map((e) => e.entry_id);
const seasons = new Seasons(gameweeks);

describe("with league 634's real data (GW1-5)", () => {
  const verdicts = tradeVerdicts(trades, seasons, transactions);

  it("judges every processed trade, newest first", () => {
    expect(verdicts).toHaveLength(trades.length);
    const times = verdicts.map((v) => v.time);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it("totals each side from its players and picks the right winner", () => {
    for (const v of verdicts) {
      for (const side of [v.offerer, v.receiver]) {
        expect(side.total).toBeCloseTo(side.received.reduce((s, p) => s + p.value, 0));
        expect(side.spellTotal).toBe(side.received.reduce((s, p) => s + p.points, 0));
        for (const p of side.received) {
          // A player's worth is what he did for you plus anything he was traded on for.
          expect(p.value).toBeCloseTo(p.points + (p.onward?.value ?? 0));
          if (p.onward) expect(p.droppedEvent).toBeNull();
        }
      }
      expect(v.margin).toBe(Math.round(Math.abs(v.offerer.total - v.receiver.total)));
      if (v.winner !== null) {
        const winning = v.winner === v.offerer.entryId ? v.offerer : v.receiver;
        const losing = winning === v.offerer ? v.receiver : v.offerer;
        expect(winning.total).toBeGreaterThan(losing.total);
      }
    }
  });

  it("gives every manager a ledger row and counts each trade twice", () => {
    const ledger = tradeLedger(verdicts, entryIds);
    expect(ledger).toHaveLength(14);
    expect(ledger.reduce((s, r) => s + r.trades, 0)).toBe(verdicts.length * 2);
    for (const r of ledger) expect(r.net).toBe(r.gained - r.given);
  });

  it("finds waiver battles with one line per manager and at most one winner", () => {
    const battles = waiverBattles(transactions, seasons);
    expect(battles.length).toBeGreaterThan(0);
    for (const b of battles) {
      const managers = b.claims.map((c) => c.entryId);
      expect(new Set(managers).size).toBe(managers.length);
      expect(managers.length).toBeGreaterThanOrEqual(2);
      expect(b.claims.filter((c) => c.result === "a").length).toBeLessThanOrEqual(1);
    }
  });

  it("counts every waiver claim in the season record", () => {
    const record = waiverRecord(transactions, seasons, entryIds);
    expect(record.reduce((s, r) => s + r.claims, 0)).toBe(transactions.filter((t) => t.kind === "w").length);
  });

  it("counts a player's points once however many times he was signed", () => {
    const sign = (id: number, event: number): Transaction => ({ ...transactions[0], id, added: `2026-10-0${id}T10:00:00Z`, entry: 50, element_in: 7, event, kind: "f", result: "a" });
    const s = new Seasons([4, 5, 6].map((event) => ({ event, points: { 7: event }, squads: { 50: { played: [7], bench: [] } } })));
    // Twice in gameweek 4, then dropped and signed again between 5 and 6.
    const [row] = waiverRecord([sign(1, 4), sign(2, 4), sign(3, 6)], s, [50]);
    expect(row).toMatchObject({ freeAgents: 3, pickupPoints: 15 });
  });

  it("knows how every currently owned player was acquired", () => {
    const latest = gameweeks.at(-1)!;
    const owned = Object.values(latest.squads).flatMap((s) => [...s.played, ...s.bench]);
    for (const el of owned) {
      const stints = playerJourney(el, seasons, { transactions, trades, draft });
      expect(stints.every((s) => s.how !== "unknown"), `player ${el}`).toBe(true);
    }
  });

  it("knows how every finished spell ended", () => {
    const everyone = new Set(gameweeks.flatMap((g) => Object.values(g.squads).flatMap((s) => [...s.played, ...s.bench])));
    for (const el of everyone) {
      const stints = playerJourney(el, seasons, { transactions, trades, draft });
      // Every spell followed by another manager's must have ended in a drop or a trade.
      stints.slice(0, -1).forEach((s) => expect(s.ended, `player ${el} with ${s.entryId} to GW${s.to}`).toBeDefined());
    }
  });

  it("follows a drafted player through a trade (Sarr: drafted by Daire, traded to Michael)", () => {
    const SARR = 208;
    const pick = draft.find((d) => d.element === SARR)!;
    expect(pick.entry).toBe(1679);
    const stints = playerJourney(SARR, seasons, { transactions, trades, draft });
    expect(stints[0]).toMatchObject({ entryId: 1679, from: 1, to: 1, how: "draft", draftPick: pick.index, ended: { how: "traded", to: 1447 } });
    expect(stints[1]).toMatchObject({ entryId: 1447, from: 2, how: "trade" });
  });
});

// Small hand-made seasons where the right answers are easy to check.
function gw(event: number, points: Record<number, number>, squads: Record<number, [number[], number[]]>): Gameweek {
  return {
    event,
    points,
    squads: Object.fromEntries(Object.entries(squads).map(([id, [played, bench]]) => [id, { played, bench }])),
  };
}

function trade(id: number, event: number, offered: number, received: number, items: [number, number][], time: string): Trade {
  return {
    id,
    event,
    offered_entry: offered,
    received_entry: received,
    offer_time: time,
    response_time: time,
    state: "p",
    tradeitem_set: items.map(([element_in, element_out]) => ({ element_in, element_out })),
  };
}

describe("following a player through onward trades (real data)", () => {
  const verdicts = tradeVerdicts(trades, seasons, transactions);

  it("credits Daire's Saka with Szoboszlai, who he got for him the same evening", () => {
    const SAKA = 12;
    const morning = verdicts.find((v) => v.time.startsWith("2026-08-26T08:03"))!;
    const saka = morning.offerer.received.find((p) => p.element === SAKA)!;
    expect(morning.offerer.entryId).toBe(1679);
    expect(saka.points).toBe(0);
    expect(saka.onward?.event).toBe(2);
    expect(saka.value).toBeGreaterThan(0);
  });

  it("never lets following chains change the overall trade table", () => {
    const ledger = tradeLedger(verdicts, entryIds);
    const daire = ledger.find((r) => r.entryId === 1679)!;
    expect(daire.net).toBe(-45);
  });
});

describe("trades undone the same gameweek", () => {
  const { trades: effective, reversals } = cancelReversals(trades);
  const SAKA = 12;
  const SZOBOSZLAI = 368;

  it("treats Daire sending Saka back to Ross for Szoboszlai as an undo", () => {
    expect(reversals).toEqual([
      { tradeId: 101798, undoneBy: 106984, undoneAt: "2026-08-26T18:29:17.089599Z", players: [SZOBOSZLAI, SAKA] },
    ]);
    expect(effective.find((t) => t.id === 106984)).toBeUndefined();
    const morning = effective.find((t) => t.id === 101798)!;
    // What was left: Daire gets Hill (60) and Doku (400) for Mitchell (204) and Groß (124).
    expect(morning.tradeitem_set).toEqual([
      { element_in: 60, element_out: 204 },
      { element_in: 400, element_out: 124 },
    ]);
  });

  it("leaves every other trade alone", () => {
    expect(effective).toHaveLength(trades.length - 1);
    expect(reversals).toHaveLength(1);
  });

  it("no longer shows Saka passing through Daire", () => {
    expect(passedThrough(SAKA, effective, seasons)).toEqual([]);
  });

  it("does not treat a later trade as an undo if it does anything else too", () => {
    const t1 = trade(1, 2, 1, 2, [[20, 10]], "2026-08-20T10:00:00Z");
    const t2 = trade(2, 2, 1, 2, [[10, 20], [30, 40]], "2026-08-20T11:00:00Z");
    expect(cancelReversals([t1, t2]).reversals).toEqual([]);
  });

  it("does not treat a swap back in a later gameweek as an undo", () => {
    const t1 = trade(1, 2, 1, 2, [[20, 10]], "2026-08-20T10:00:00Z");
    const t2 = trade(2, 3, 2, 1, [[20, 10]], "2026-08-28T11:00:00Z");
    expect(cancelReversals([t1, t2]).reversals).toEqual([]);
  });

  it("recognises the swap back whichever manager offers it", () => {
    const t1 = trade(1, 2, 1, 2, [[20, 10]], "2026-08-20T10:00:00Z");
    const t2 = trade(2, 2, 2, 1, [[20, 10]], "2026-08-20T11:00:00Z");
    expect(cancelReversals([t1, t2]).trades).toEqual([]);
  });
});

describe("players passed straight through", () => {
  it("spots Daire having Saka for a moment in GW2 without him ever playing for Daire", () => {
    const SAKA = 12;
    const stints = playerJourney(SAKA, seasons, { transactions, trades, draft });
    expect(stints.map((s) => s.entryId)).toEqual([174816]);
    expect(passedThrough(SAKA, trades, seasons)).toEqual([{ entryId: 1679, event: 2 }]);
  });
});

describe("points rules", () => {
  // Manager 1 owns player 10 in GW1-2, benches him in GW2, then loses him.
  const s = new Seasons([
    gw(1, { 10: 5 }, { 1: [[10], []] }),
    gw(2, { 10: 7 }, { 1: [[], [10]] }),
    gw(3, { 10: 9 }, { 2: [[10], []] }),
  ]);

  it("only counts points from the XI, and stops when the player leaves", () => {
    expect(s.spell(10, 1, 1)).toEqual({ points: 5, benchPoints: 7, gameweeks: 2, stillOwned: false });
    expect(s.spell(10, 2, 3)).toEqual({ points: 9, benchPoints: 0, gameweeks: 1, stillOwned: true });
  });

  it("marks a trade pending until a gameweek has been played", () => {
    const [v] = tradeVerdicts([trade(1, 4, 1, 2, [[20, 10]], "2026-10-01T00:00:00Z")], s);
    expect(v.pending).toBe(true);
  });
});

describe("Adam's example: Ndiaye for Saka, then Saka straight on for Bruno", () => {
  // Daire (1) gives Ndiaye (100) to Ross (2) for Saka (200), then passes Saka
  // to Mark (3) for Bruno (300) before he plays. Ndiaye scores 2 for Ross,
  // Saka 10 for Mark, Bruno 30 for Daire.
  const s = new Seasons([
    gw(1, {}, { 1: [[100], []], 2: [[200], []], 3: [[300], []] }),
    gw(2, { 100: 2, 200: 10, 300: 30 }, { 1: [[300], []], 2: [[100], []], 3: [[200], []] }),
  ]);
  const verdicts = tradeVerdicts(
    [
      trade(1, 2, 1, 2, [[200, 100]], "2026-08-20T10:00:00Z"),
      trade(2, 2, 1, 3, [[300, 200]], "2026-08-20T11:00:00Z"),
    ],
    s,
  );
  const first = verdicts.find((v) => v.id === 1)!;
  const second = verdicts.find((v) => v.id === 2)!;

  it("gives Daire the first trade, because Saka became Bruno", () => {
    expect(first.offerer.received[0]).toMatchObject({ points: 0, value: 30, raw: 10 });
    expect(first.offerer.received[0].onward).toMatchObject({ tradeId: 2, received: [300], value: 30 });
    expect(first.receiver.total).toBe(2);
    expect(first.winner).toBe(1);
    expect(first.margin).toBe(28);
  });

  it("gives Daire the second trade too", () => {
    expect(second.offerer.total).toBe(30);
    expect(second.receiver.total).toBe(10);
    expect(second.winner).toBe(1);
    expect(second.margin).toBe(20);
  });

  it("agrees with the overall table, which counts Bruno once", () => {
    const daire = tradeLedger(verdicts, [1, 2, 3]).find((r) => r.entryId === 1)!;
    expect(daire.net).toBe(28);
  });
});

describe("onward trades with more than one player, and drops", () => {
  // Trades are always even in FPL Draft. Manager 1 gets 200 for 100, then
  // sends 200 + 201 to manager 3 for 300 + 301, who score 30 and 10 for him.
  const s = new Seasons([
    gw(1, {}, { 1: [[100, 201], []], 2: [[200], []], 3: [[300, 301], []] }),
    gw(2, { 300: 30, 301: 10 }, { 1: [[300, 301], []], 2: [[100], []], 3: [[200, 201], []] }),
  ]);

  it("gives a player an equal share of what came back when he went with others", () => {
    const verdicts = tradeVerdicts(
      [
        trade(1, 2, 1, 2, [[200, 100]], "2026-08-20T10:00:00Z"),
        trade(2, 2, 1, 3, [[300, 200], [301, 201]], "2026-08-20T11:00:00Z"),
      ],
      s,
    );
    const p = verdicts.find((v) => v.id === 1)!.offerer.received[0];
    expect(p.onward?.sentWith).toEqual([200, 201]);
    expect(p.onward?.received).toEqual([300, 301]);
    expect(p.value).toBe(20); // (30 + 10) / 2
  });

  it("stops following a player once he's dropped", () => {
    const dropped = new Seasons([
      gw(1, {}, { 1: [[100], []], 2: [[200], []] }),
      gw(2, { 200: 4, 100: 1 }, { 1: [[200], []], 2: [[100], []] }),
      gw(3, { 400: 9 }, { 1: [[400], []], 2: [[100], []] }),
    ]);
    const drop: Transaction = {
      id: 1, entry: 1, event: 3, kind: "w", result: "a", element_in: 400, element_out: 200, priority: 1, added: "2026-08-25T00:00:00Z",
    };
    const [v] = tradeVerdicts([trade(1, 2, 1, 2, [[200, 100]], "2026-08-20T10:00:00Z")], dropped, [drop]);
    expect(v.offerer.received[0]).toMatchObject({ points: 4, value: 4, onward: null, droppedEvent: 3 });
  });
});

describe("passing a player straight on in another trade", () => {
  // GW2: A (1) gives X (100) to B (2) for S (200). A then passes S to C (3) for Y (300).
  // S scores 10 for C, Y scores 4 for A, X scores 6 for B.
  const s = new Seasons([
    gw(1, {}, { 1: [[100], []], 2: [[200], []], 3: [[300], []] }),
    gw(2, { 100: 6, 200: 10, 300: 4 }, { 1: [[300], []], 2: [[100], []], 3: [[200], []] }),
  ]);
  const verdicts = tradeVerdicts(
    [
      trade(1, 2, 1, 2, [[200, 100]], "2026-08-20T10:00:00Z"),
      trade(2, 2, 1, 3, [[300, 200]], "2026-08-20T11:00:00Z"),
    ],
    s,
  );
  const ledger = tradeLedger(verdicts, [1, 2, 3]);
  const a = ledger.find((r) => r.entryId === 1)!;

  it("scores A as having turned X into Y, not charging S twice", () => {
    expect(a.gained).toBe(4); // Y for A (S never played for A)
    expect(a.given).toBe(6); // X for B; S was traded in, so not charged
    expect(a.net).toBe(-2);
  });

  it("still counts S against C's trade partner normally", () => {
    const c = ledger.find((r) => r.entryId === 3)!;
    expect(c.gained).toBe(10);
    expect(c.given).toBe(4);
  });
});

describe("waiver battles", () => {
  const s = new Seasons([gw(3, { 50: 8 }, { 1: [[50], []] })]);
  const claim = (entry: number, result: Transaction["result"], priority: number, out: number): Transaction => ({
    id: entry * 100 + priority,
    entry,
    event: 3,
    kind: "w",
    result,
    element_in: 50,
    element_out: out,
    priority,
    added: "2026-09-01T00:00:00Z",
  });

  it("shows each manager once, winner first, with what he's scored since", () => {
    const [b] = waiverBattles([claim(2, "di", 1, 7), claim(1, "a", 1, 5), claim(2, "do", 2, 8), claim(3, "di", 3, 9)], s);
    expect(b.claims.map((c) => [c.entryId, c.result])).toEqual([
      [1, "a"],
      [2, "di"],
      [3, "di"],
    ]);
    expect(b.winnerPoints).toBe(8);
  });

  it("ignores a player only one manager wanted", () => {
    expect(waiverBattles([claim(1, "a", 1, 5), claim(1, "di", 2, 6)], s)).toEqual([]);
  });
});

describe("trade verdicts over time", () => {
  const { trades: effective } = cancelReversals(trades);
  const verdicts = tradeVerdicts(effective, seasons, transactions);
  const timeline = tradeTimeline(effective, seasons, transactions);

  it("ends every trade's timeline on the card's verdict", () => {
    for (const v of verdicts) {
      const points = timeline.get(v.id) ?? [];
      if (v.pending) {
        expect(points).toEqual([]);
        continue;
      }
      expect(points.at(-1)).toEqual({
        event: seasons.lastEvent,
        offerer: v.offerer.total,
        receiver: v.receiver.total,
        winner: v.winner,
        margin: v.margin,
      });
    }
  });

  it("has a point for every gameweek from the trade's own to the latest", () => {
    for (const v of verdicts.filter((x) => !x.pending)) {
      const events = timeline.get(v.id)!.map((p) => p.event);
      expect(events).toEqual(Array.from({ length: seasons.lastEvent - v.event + 1 }, (_, i) => v.event + i));
    }
  });

  it("matches the verdict as it stood after each gameweek", () => {
    for (const event of [2, 3, 4]) {
      const then = tradeVerdicts(effective, seasons.upTo(event), transactions);
      for (const v of then.filter((x) => !x.pending)) {
        const point = timeline.get(v.id)!.find((p) => p.event === event)!;
        expect([point.offerer, point.receiver, point.winner, point.margin]).toEqual([
          v.offerer.total,
          v.receiver.total,
          v.winner,
          v.margin,
        ]);
      }
    }
  });

  it("shows Ross pulling away from Daire on the 26 August trade", () => {
    const ROSS = 174816;
    const points = timeline.get(101798)!;
    expect(points.map((p) => [p.event, p.winner, p.margin])).toEqual([
      [2, ROSS, 12],
      [3, ROSS, 21],
      [4, ROSS, 37],
      [5, ROSS, 54],
    ]);
    expect(timelineStory(points)).toEqual({ changes: 0, everyWeek: ROSS, comeback: null });
  });

  it("shows Daire coming from 5 behind on Michael's GW2 trade", () => {
    const DAIRE = 1679;
    const points = timeline.get(112088)!;
    expect(points.map((p) => [p.event, p.winner, p.margin])).toEqual([
      [2, 1447, 5],
      [3, DAIRE, 5],
      [4, DAIRE, 8],
      [5, DAIRE, 14],
    ]);
    expect(timelineStory(points)).toEqual({ changes: 1, everyWeek: null, comeback: { entryId: DAIRE, from: 5 } });
  });
});

describe("telling a trade's story", () => {
  const at = (event: number, winner: number | null, margin: number): TimelinePoint => ({ event, offerer: 0, receiver: 0, winner, margin });

  it("counts the lead changing hands, ignoring level weeks", () => {
    const story = timelineStory([at(1, 1, 3), at(2, null, 0), at(3, 2, 4), at(4, 1, 2), at(5, 1, 6)]);
    expect(story.changes).toBe(2);
    expect(story.everyWeek).toBeNull();
    expect(story.comeback).toEqual({ entryId: 1, from: 4 });
  });

  it("has no comeback when it's level now", () => {
    expect(timelineStory([at(1, 1, 3), at(2, null, 0)])).toEqual({ changes: 0, everyWeek: null, comeback: null });
  });

  it("swings once the onward trade at the end of a chain pays off", () => {
    // Adam's example, a week at a time: Ndiaye (100) scores for Ross (2) in
    // GW2; Bruno (300, what Saka became) only gets going for Daire (1) in GW3.
    const s = new Seasons([
      gw(1, {}, { 1: [[100], []], 2: [[200], []], 3: [[300], []] }),
      gw(2, { 100: 6 }, { 1: [[300], []], 2: [[100], []], 3: [[200], []] }),
      gw(3, { 100: 1, 300: 12 }, { 1: [[300], []], 2: [[100], []], 3: [[200], []] }),
    ]);
    const swaps = [
      trade(1, 2, 1, 2, [[200, 100]], "2026-08-20T10:00:00Z"),
      trade(2, 2, 1, 3, [[300, 200]], "2026-08-20T11:00:00Z"),
    ];
    const points = tradeTimeline(swaps, s).get(1)!;
    expect(points).toEqual([
      { event: 2, offerer: 0, receiver: 6, winner: 2, margin: 6 },
      { event: 3, offerer: 12, receiver: 7, winner: 1, margin: 5 },
    ]);
    expect(timelineStory(points).comeback).toEqual({ entryId: 1, from: 6 });
  });

  it("counts an onward trade made after the cut-off for nothing yet", () => {
    // Manager 1 gets 200 in GW2, then passes him on for 300 effective GW3.
    const s = new Seasons([
      gw(1, {}, { 1: [[100], []], 2: [[200], []], 3: [[300], []] }),
      gw(2, { 200: 4, 100: 2 }, { 1: [[200], []], 2: [[100], []], 3: [[300], []] }),
      gw(3, { 300: 9 }, { 1: [[300], []], 2: [[100], []], 3: [[200], []] }),
    ]);
    const swaps = [
      trade(1, 2, 1, 2, [[200, 100]], "2026-08-20T10:00:00Z"),
      trade(2, 3, 1, 3, [[300, 200]], "2026-08-27T10:00:00Z"),
    ];
    const points = tradeTimeline(swaps, s).get(1)!;
    expect(points.map((p) => [p.offerer, p.receiver])).toEqual([
      [4, 2],
      [13, 2],
    ]);
    expect(points.at(-1)!.offerer).toBe(tradeVerdicts(swaps, s).find((v) => v.id === 1)!.offerer.total);
  });
});
