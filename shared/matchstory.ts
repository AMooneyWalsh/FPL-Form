// The lines under the score on a match picture. What's worth saying changes
// with the gameweek: before it, who should win and why; during it, what's
// still to come; after it, why it went the way it did. See docs/share-cards.md.

import { bestXi } from "./lineups";
import { gamesOf, type LiveGameweek, type LivePlayer, type LiveSquad } from "./live";
import { listOf, ordinal } from "./recap";
import { POSITIONS, type Position } from "./scoring";
import { computeStandings, type StandingRow } from "./standings";
import type { LeagueDetails, SquadRules } from "./types";
import { outlook, winChance, type ExpectedPerGame, type WinChance } from "./winchance";
import { pts } from "./words";

/** "Last met" and "Adam won 37-29 in gameweek 5". With `values` instead, a number for each side. */
export interface Fact {
  label: string;
  text?: string;
  values?: [string, string];
}

/** How one manager and one player are called. */
export interface StoryNames {
  manager: (entry: number) => string;
  player: (element: number) => string;
}

const AREAS: Record<Position, string> = { GKP: "in goal", DEF: "in defence", MID: "in midfield", FWD: "up front" };
/** Differences smaller than this (in expected points) aren't worth calling an edge. */
const EDGE = 1;
/** A winner with less than this chance at the deadline pulled off an upset. */
export const UPSET = 0.42;
/** A score worth naming a player for while the gameweek is on. */
const STAR = 6;
/** Most players to name in "Next up". */
const NAMED = 4;

// ---------------------------------------------------------------- before

export interface BeforeInput {
  league: LeagueDetails;
  event: number;
  home: number;
  away: number;
  /** Each side's expected points by position. */
  positions: Record<Position, [number, number]>;
}

/** The case for each side: recent scores, the last time they met, where the gap is. */
export function beforeFacts(i: BeforeInput, n: StoryNames): Fact[] {
  const facts: Fact[] = [];
  const [home, away] = [n.manager(i.home), n.manager(i.away)];
  const [h, a] = [averageOf(i.league, i.home, i.event), averageOf(i.league, i.away, i.event)];
  if (h !== null && a !== null) {
    facts.push({ label: "Last five average", values: [String(h), String(a)] });
  }
  facts.push(lastMeeting(i, n));
  const gaps = POSITIONS.map((pos) => ({ pos, gap: i.positions[pos][0] - i.positions[pos][1] })).sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap));
  const big = gaps[0];
  if (Math.abs(big.gap) >= EDGE) {
    facts.push({ label: "Biggest edge", text: `${big.gap > 0 ? home : away} ${AREAS[big.pos]}, by ${Math.abs(big.gap).toFixed(1)}` });
    const other = gaps.find((g) => Math.sign(g.gap) === -Math.sign(big.gap) && Math.abs(g.gap) >= EDGE);
    if (other) facts.push({ label: "The other way", text: `${other.gap > 0 ? home : away} ${AREAS[other.pos]}, by ${Math.abs(other.gap).toFixed(1)}` });
  }
  return facts;
}

/** Average of a manager's last five scores before a gameweek, rounded. */
function averageOf(league: LeagueDetails, entry: number, event: number): number | null {
  const id = league.league_entries.find((e) => e.entry_id === entry)?.id;
  const last = league.matches
    .filter((m) => m.finished && m.event < event && (m.league_entry_1 === id || m.league_entry_2 === id))
    .sort((x, y) => x.event - y.event)
    .slice(-5)
    .map((m) => (m.league_entry_1 === id ? m.league_entry_1_points : m.league_entry_2_points));
  return last.length === 0 ? null : Math.round(last.reduce((s, x) => s + x, 0) / last.length);
}

function lastMeeting(i: BeforeInput, n: StoryNames): Fact {
  const entryOf = new Map(i.league.league_entries.map((e) => [e.id, e.entry_id]));
  const met = i.league.matches
    .filter((m) => m.finished && m.event < i.event)
    .map((m) => ({ event: m.event, a: entryOf.get(m.league_entry_1), b: entryOf.get(m.league_entry_2), x: m.league_entry_1_points, y: m.league_entry_2_points }))
    .filter((m) => (m.a === i.home && m.b === i.away) || (m.a === i.away && m.b === i.home))
    .sort((p, q) => q.event - p.event)[0];
  if (!met) return { label: "Last met", text: "First meeting this season" };
  const score = `${Math.max(met.x, met.y)}-${Math.min(met.x, met.y)}`;
  if (met.x === met.y) return { label: "Last met", text: `Drew ${score} in gameweek ${met.event}` };
  return { label: "Last met", text: `${n.manager((met.x > met.y ? met.a : met.b)!)} won ${score} in gameweek ${met.event}` };
}

// ---------------------------------------------------------------- during

/** Where it's heading: the finish each side is on course for, who's next, and the best score so far. */
export function duringFacts(home: LiveSquad, away: LiveSquad, gw: LiveGameweek, expected: ExpectedPerGame, when: (iso: string) => string, n: StoryNames): Fact[] {
  const facts: Fact[] = [];
  const finish = (s: LiveSquad) => Math.round(s.score + outlook(s, gw, expected).mean);
  facts.push({ label: "On course for", values: [String(finish(home)), String(finish(away))] });

  const waiting = (s: LiveSquad) => s.players.filter((p) => p.counts).flatMap((p) => gamesOf(p.teamId, gw).filter((f) => !f.started && f.kickoff).map((f) => ({ p, at: f.kickoff! })));
  const sides = [home, away].map((s) => ({ s, games: waiting(s) }));
  const next = sides.flatMap((x) => x.games.map((g) => g.at)).sort()[0];
  if (next) {
    const on = sides
      .map(({ s, games }) => ({ name: n.manager(s.entryId), players: [...new Set(games.filter((g) => g.at === next).map((g) => g.p.element))] }))
      .filter((x) => x.players.length > 0);
    // Names while they fit, otherwise how many each has.
    const few = on.reduce((t, x) => t + x.players.length, 0) <= NAMED;
    const who = on.map((x) => (few ? `${listOf(x.players.map(n.player))} (${x.name})` : `${x.name} has ${x.players.length}`));
    facts.push({ label: "Next up", text: `${when(next)}: ${few ? who.join(", ") : listOf(who)}` });
  }
  const star = starOf([home, away]);
  if (star && star.p.points >= STAR) facts.push({ label: "Star so far", text: `${n.player(star.p.element)} (${n.manager(star.s.entryId)}), ${pts(star.p.points)}` });
  return facts;
}

/** The highest scorer who counted, and whose he is. */
function starOf(squads: LiveSquad[]): { p: LivePlayer; s: LiveSquad } | null {
  const all = squads.flatMap((s) => s.players.filter((p) => p.counts).map((p) => ({ p, s })));
  return all.sort((x, y) => y.p.points - x.p.points || x.p.slot - y.p.slot)[0] ?? null;
}

// ---------------------------------------------------------------- after

export interface AfterInput {
  league: LeagueDetails;
  event: number;
  home: LiveSquad;
  away: LiveSquad;
  rules: SquadRules;
  /** The table with this gameweek in it. */
  table: StandingRow[];
  /** Expected points at the deadline, if they were saved. */
  xp?: ((p: LivePlayer) => number) | null;
  /** The chance each side had at the deadline, if that was saved. */
  before?: WinChance | null;
}

/** Why it went that way, most telling first: an upset, points left on a bench that would have changed it, the star, the let-down, the table. */
export function afterFacts(i: AfterInput, n: StoryNames): Fact[] {
  const facts: Fact[] = [];
  const { home, away } = i;
  const winner = home.score === away.score ? null : home.score > away.score ? home : away;
  const loser = winner === null ? null : winner === home ? away : home;

  if (i.xp) {
    const xp = i.xp;
    const over = (s: LiveSquad) => {
      const d = s.score - s.players.filter((p) => p.slot <= i.rules.play).reduce((t, p) => t + xp(p), 0);
      return `${d >= 0 ? "+" : ""}${d.toFixed(1)}`;
    };
    facts.push({ label: "Against expected", values: [over(home), over(away)] });
  }
  if (winner && i.before) {
    const chance = winner === home ? i.before.home : i.before.away;
    if (chance < UPSET) facts.push({ label: "Upset", text: `${n.manager(winner.entryId)} had a ${Math.max(1, Math.round(chance * 100))}% chance at the deadline` });
  }
  if (loser && winner) {
    const by = new Map(loser.players.map((p) => [p.element, p]));
    const best = bestXi([...by.keys()], (el) => by.get(el)!.points, (el) => by.get(el)!.position, i.rules).points;
    if (best > winner.score) facts.push({ label: "Bench regret", text: `${n.manager(loser.entryId)}'s best XI would have won it, ${best}-${winner.score}` });
  }
  const star = starOf([home, away]);
  if (star && star.p.points > 0) {
    const over = i.xp ? star.p.points - i.xp(star.p) : 0;
    facts.push({ label: "Star", text: `${n.player(star.p.element)} (${n.manager(star.s.entryId)}), ${pts(star.p.points)}${over >= 1 ? `, ${over.toFixed(1)} over expected` : ""}` });
  }
  if (i.xp) {
    const xp = i.xp;
    const worst = [loser ?? home, ...(loser ? [] : [away])]
      .flatMap((s) => s.players.filter((p) => p.counts).map((p) => ({ p, s, short: xp(p) - p.points })))
      .sort((x, y) => y.short - x.short)[0];
    if (worst && worst.short >= 2) facts.push({ label: "Let-down", text: `${n.player(worst.p.element)} (${n.manager(worst.s.entryId)}), ${pts(worst.p.points)} from ${xp(worst.p).toFixed(1)} expected` });
  }
  const was = new Map(computeStandings(i.league, i.event - 1).filter((r) => r.played > 0).map((r) => [r.entryId, r.rank]));
  const moves = [home, away].flatMap((s) => {
    const now = i.table.find((r) => r.entryId === s.entryId)?.rank;
    const then = was.get(s.entryId);
    if (now === undefined || then === undefined) return [];
    return [{ name: n.manager(s.entryId), now, move: then - now }];
  });
  if (moves.some((m) => m.move !== 0)) {
    facts.push({ label: "Table", text: moves.map((m) => (m.move === 0 ? `${m.name} stays ${ordinal(m.now)}` : `${m.name} ${m.move > 0 ? "up" : "down"} to ${ordinal(m.now)}`)).join(", ") });
  }
  return facts;
}

/** The chance each side had before a ball was kicked, with the XIs they picked and the expected points saved at the deadline. */
export function chanceBefore(home: LiveSquad, away: LiveSquad, gw: LiveGameweek, expected: ExpectedPerGame): WinChance {
  const unplayed: LiveGameweek = { ...gw, fixtures: gw.fixtures.map((f) => ({ ...f, started: false, finished: false, finishedProvisional: false, minutes: 0 })) };
  const picked = (s: LiveSquad) => ({ score: 0, players: s.players.map((p) => ({ ...p, counts: p.slot <= 11, status: "to-play" as const })) });
  return winChance(picked(home), picked(away), unplayed, expected);
}
