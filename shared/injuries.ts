// Injury impact: who's been hit hardest by players being missing.
//
// Right now: FPL's own flags (injured, suspended, doubtful) on each manager's
// current squad, weighted by how many points those players usually score.
//
// Season so far: FPL doesn't keep past injury news, so a "missed game" is a
// regular (played in at least 2 of his club's previous 3 matches) who got no
// minutes while his club played. That catches injuries, bans and droppings
// alike. Points lost are his average over his last 3 appearances.
// See docs/injuries.md.

import type { Gameweek } from "./gameweek";
import type { PointsBreakdown } from "./scoring";
import type { Player } from "./types";

export interface InjuredNow {
  player: Player;
  /** 0 to 1: how likely he is to miss the next match. */
  missChance: number;
  /** Points a game he'd usually bring, times the chance he misses. */
  impact: number;
}

export interface InjuriesNowRow {
  entryId: number;
  players: InjuredNow[];
  out: number;
  doubtful: number;
  /** Sum of impacts: points a week the squad is likely to be missing. */
  impact: number;
}

/** How likely FPL thinks a flagged player is to miss the next match. */
export function missChance(p: Player): number {
  if (!p.status || p.status === "a") return 0;
  if (p.chanceNext !== null) return Math.max(0, Math.min(1, 1 - p.chanceNext / 100));
  return p.status === "d" ? 0.5 : 1;
}

/** Each manager's flagged players right now, worst hit first. */
export function injuriesNow(players: Player[], owners: Map<number, number | null>, entryIds: number[]): InjuriesNowRow[] {
  const rows = new Map<number, InjuriesNowRow>(entryIds.map((id) => [id, { entryId: id, players: [], out: 0, doubtful: 0, impact: 0 }]));
  for (const p of players) {
    const owner = owners.get(p.id);
    const row = owner != null ? rows.get(owner) : undefined;
    const miss = missChance(p);
    if (!row || miss === 0) continue;
    const impact = p.pointsPerGame * miss;
    row.players.push({ player: p, missChance: miss, impact });
    if (miss >= 1) row.out++;
    else row.doubtful++;
    row.impact += impact;
  }
  for (const r of rows.values()) r.players.sort((a, b) => b.impact - a.impact);
  return [...rows.values()].sort((a, b) => b.impact - a.impact || b.out - a.out);
}

export interface Absence {
  entryId: number;
  element: number;
  event: number;
  /** His average over his last 3 appearances before this gameweek. */
  usual: number;
}

export interface MissedRow {
  entryId: number;
  /** Games regulars in their squad missed. */
  missed: number;
  /** Estimated points those games would have brought. */
  pointsLost: number;
  /** Per player: games missed and points lost, most first. */
  players: { element: number; games: number; pointsLost: number }[];
}

/**
 * Season so far: every game a regular in someone's squad missed. Needs each
 * gameweek's breakdown with minutes and the clubs that played; weeks without
 * them are skipped (and don't count towards anyone's recent form either).
 */
export function missedGames(
  gameweeks: Gameweek[],
  breakdowns: PointsBreakdown[],
  players: { id: number; teamId: number }[],
  /** Last finished gameweek: one still being played would count everyone yet to play as missing. */
  lastFinished: number,
): { rows: MissedRow[]; absences: Absence[] } {
  const teamOf = new Map(players.map((p) => [p.id, p.teamId]));
  const usable = new Map(breakdowns.filter((b) => b.played && b.teams).map((b) => [b.event, b]));
  const sorted = [...gameweeks].sort((a, b) => a.event - b.event).filter((g) => usable.has(g.event) && g.event <= lastFinished);
  // Per player, his club's matches so far: minutes and points in each.
  const history = new Map<number, { minutes: number; points: number }[]>();
  const absences: Absence[] = [];
  for (const gw of sorted) {
    const b = usable.get(gw.event)!;
    const teams = new Set(b.teams);
    for (const [id, squad] of Object.entries(gw.squads)) {
      for (const el of [...squad.played, ...squad.bench]) {
        const team = teamOf.get(el);
        if (team === undefined || !teams.has(team)) continue;
        if ((b.played![el]?.[0] ?? 0) > 0) continue;
        const past = history.get(el) ?? [];
        const recent = past.slice(-3);
        if (recent.length < 3 || recent.filter((m) => m.minutes > 0).length < 2) continue;
        const apps = past.filter((m) => m.minutes > 0).slice(-3);
        absences.push({ entryId: Number(id), element: el, event: gw.event, usual: apps.reduce((s, m) => s + m.points, 0) / apps.length });
      }
    }
    // Then record this week for every player whose club played, owned or not.
    for (const p of players) {
      if (!teams.has(p.teamId)) continue;
      push(history, p.id, { minutes: b.played![p.id]?.[0] ?? 0, points: gw.points[p.id] ?? 0 });
    }
  }
  const rows = new Map<number, MissedRow>();
  for (const id of Object.keys(sorted.at(-1)?.squads ?? {}).map(Number)) rows.set(id, { entryId: id, missed: 0, pointsLost: 0, players: [] });
  const per = new Map<string, { element: number; games: number; pointsLost: number }>();
  for (const a of absences) {
    let row = rows.get(a.entryId);
    if (!row) rows.set(a.entryId, (row = { entryId: a.entryId, missed: 0, pointsLost: 0, players: [] }));
    row.missed++;
    row.pointsLost += a.usual;
    const key = `${a.entryId}:${a.element}`;
    let p = per.get(key);
    if (!p) {
      per.set(key, (p = { element: a.element, games: 0, pointsLost: 0 }));
      row.players.push(p);
    }
    p.games++;
    p.pointsLost += a.usual;
  }
  for (const r of rows.values()) r.players.sort((a, b) => b.pointsLost - a.pointsLost);
  return { rows: [...rows.values()].sort((a, b) => b.pointsLost - a.pointsLost), absences };
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
}
