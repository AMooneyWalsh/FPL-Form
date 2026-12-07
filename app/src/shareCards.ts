// Share cards for whole sections (tables, leaderboards, records), so most of
// the site can be posted in the league chat as a picture. The match, trade,
// manager and tracker cards live next to their own pages. See docs/share-cards.md.

import { slug, type ShareBlock, type ShareCard, type ShareRow, type ShareTag, type TableRow } from "../../shared/share";
import type { StandingRow } from "../../shared/standings";
import type { LeagueData } from "./data";

/** A card with the league name on top, the way every section card starts. */
export function sectionCard(
  data: LeagueData,
  o: { title: string; subtitle?: string; tag?: ShareTag; blocks: ShareBlock[]; caption: string; file: string; wide?: boolean },
): ShareCard {
  return { kicker: data.league.league.name, ...o, file: slug(o.file) };
}

/** A manager's short name, e.g. "Ruairi G". */
export function who(data: LeagueData, id: number): string {
  return data.labels.get(id) ?? "Someone";
}

/** "1  Ben": place and short name, for the first column of a table. */
export function placed(data: LeagueData, rank: number, id: number): string {
  return `${rank}  ${who(data, id)}`;
}

/** "+3", "0", "-2". */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/** Green for plus, red for minus, plain for zero. */
export function toneOf(n: number) {
  return n > 0 ? ("good" as const) : n < 0 ? ("bad" as const) : undefined;
}

/**
 * The league table (or the form table over a few weeks) as a wide picture,
 * with everything the site's table shows: team and manager, form, W/D/L,
 * difference, points scored and league points.
 */
export function standingsCard(
  data: LeagueData,
  rows: StandingRow[],
  myTeam: number | null,
  o: { title: string; subtitle: string; file: string; caption?: string },
): ShareCard {
  const top = rows[0];
  const table: TableRow[] = rows.map((r) => ({
    mine: r.entryId === myTeam,
    cells: [
      { text: `${r.rank}  ${r.teamName}`, sub: `     ${r.managerName}` },
      { text: "", form: r.results.slice(-5) },
      String(r.won),
      String(r.drawn),
      String(r.lost),
      signed(r.pointsFor - r.pointsAgainst),
      String(r.pointsFor),
      String(r.total),
    ],
  }));
  return sectionCard(data, {
    title: o.title,
    subtitle: o.subtitle,
    wide: true,
    blocks: [{ kind: "table", columns: ["Team", "Form", "W", "D", "L", "+/-", "Scored", "Pts"], rows: table }],
    caption: o.caption ?? (top ? `${o.title}, ${o.subtitle.toLowerCase()}: ${who(data, top.entryId)} top on ${top.total} points.` : o.title),
    file: o.file,
  });
}

/** Rows for a lines block, with the viewer's own team picked out. */
export function linesRows(rows: (ShareRow & { id?: number })[], myTeam: number | null): ShareRow[] {
  return rows.map(({ id, ...r }) => ({ ...r, mine: id !== undefined && id === myTeam }));
}
