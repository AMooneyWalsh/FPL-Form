// Share cards: the pictures someone posts in the league chat (a match result, a
// trade verdict, a manager card). This file decides the words and numbers on
// them; app/src/share.ts draws them. See docs/share-cards.md.

import type { LiveMatch, LiveSquad } from "./live";
import type { TradeSide, TradeVerdict } from "./moves";
import type { PredictedPlayer, Prediction } from "./predict";
import type { RecapMatch, RecapWords } from "./recap";
import { asPercents } from "./winchance";

// ---------------------------------------------------------------- what a card holds

/** What a colour means on a card, as on the site: green good, red bad, grey neither, red live. */
export type ShareTone = "good" | "bad" | "neutral" | "live";

/** A small pill: "Live", "Final", "Won". Outlined while it could still change, solid once it can't. */
export interface ShareTag {
  text: string;
  tone: ShareTone;
  outline?: boolean;
}

/**
 * One picture. The purple band at the top holds the kicker (usually the league
 * name), the title and an optional subtitle and tag; the blocks are stacked
 * underneath, top to bottom. The renderer adds the "draftyinhere.com" line.
 */
export interface ShareCard {
  kicker: string;
  title: string;
  subtitle?: string;
  tag?: ShareTag;
  blocks: ShareBlock[];
  /** Sent along with the picture (WhatsApp shows it as the caption). */
  caption: string;
  /** File name for the picture, without ".png". */
  file: string;
  /** Landscape, twice as wide as usual, for big grids that shouldn't be squeezed onto a phone-shaped card. */
  wide?: boolean;
}

export type ShareBlock =
  | VersusBlock
  | HeadlineBlock
  | StatsBlock
  | LinesBlock
  | FormBlock
  | TrackerBlock
  | OutcomeBlock
  | TableBlock
  | HeatBlock
  | BoardsBlock
  | PillsBlock
  | ColumnsBlock;

/** Two sides next to each other with a big number each: a match, a trade. */
export interface VersusBlock {
  kind: "versus";
  sides: [VersusSide, VersusSide];
}

export interface VersusSide {
  name: string;
  /** Under the name: team name, "got". */
  detail?: string;
  /** The big number (score, points). Left out when there isn't one yet. */
  big?: string;
  /** Small words under the big number, e.g. "points". */
  bigLabel?: string;
  /** The winner (or whoever's ahead): drawn on a green panel. */
  highlight?: boolean;
  badge?: ShareTag;
  /** One quiet line, e.g. "3 still to play". */
  note?: string;
  rows: ShareRow[];
  /** Shown instead of the rows when there are none. */
  empty?: string;
}

/** One line: a name on the left, a number on the right. */
export interface ShareRow {
  label: string;
  value?: string;
  tone?: ShareTone;
  /** The viewer's own team: picked out in purple, as on the site. */
  mine?: boolean;
}

/** One big statement, e.g. a trade verdict, with a line of explanation under it. */
export interface HeadlineBlock {
  kind: "headline";
  text: string;
  tone?: ShareTone;
  detail?: string;
}

/** Tiles of one number each, like StatTile on the site. */
export interface StatsBlock {
  kind: "stats";
  title?: string;
  items: ShareStat[];
  /** Tiles per row. Defaults to all of them in one row (up to 4). */
  columns?: number;
}

export interface ShareStat {
  value: string;
  label: string;
  /** "Best in league", "3rd worst": coloured by tone. */
  rank?: { text: string; tone: ShareTone };
}

/** A card of rows under an optional title: top scorers, results, awards. */
export interface LinesBlock {
  kind: "lines";
  title?: string;
  rows: ShareRow[];
}

/**
 * A small table, like a .data table on the site: column labels, then one row
 * each. The first column is the name (left), the rest are numbers (right).
 */
export interface TableBlock {
  kind: "table";
  title?: string;
  columns: string[];
  rows: TableRow[];
  /** The column that matters most, drawn bold. Defaults to the last. */
  strong?: number;
  /** A quiet line under the table. */
  note?: string;
  /** Smaller text and gaps, for wide tables of names. */
  compact?: boolean;
}

export interface TableRow {
  cells: (string | TableCell)[];
  /** The viewer's own team: picked out in purple, as on the site. */
  mine?: boolean;
}

export interface TableCell {
  text: string;
  tone?: ShareTone;
  /** A small grey line under the text, e.g. "Pick 98, Mark". Makes the row taller. */
  sub?: string;
  /** W/D/L chips drawn instead of the text, like the form column on the site. */
  form?: ("W" | "D" | "L")[];
}

/**
 * A grid of shaded cells, like the "Every finishing place" grid on the odds
 * page: a name per row, one cell per column, each tinted by its tone (grey
 * when none) from the card colour (mix 0) to full colour (mix 1).
 */
export interface HeatBlock {
  kind: "heat";
  columns: { label: string; tone?: ShareTone }[];
  rows: { name: string; mine?: boolean; cells: HeatCell[] }[];
  /** A quiet line under the grid. */
  note?: string;
  /** Row height in site pixels (default 15). */
  rowHeight?: number;
  /** Bigger cell text, for wide cards. */
  big?: boolean;
}

export interface HeatCell {
  text: string;
  /** 0 to 1: how far from the card colour to the tone colour. */
  mix: number;
  tone?: ShareTone;
  /** A very small chance ("<1"): drawn quieter. */
  tiny?: boolean;
}

/** W/D/L chips, e.g. the last five results. */
export interface FormBlock {
  kind: "form";
  label: string;
  results: ("W" | "D" | "L")[];
}

/**
 * The season tracker chart: one manager's league points week by week over the
 * five bands (prizes, prize race, mid table, danger, forfeit zone).
 */
export interface TrackerBlock {
  kind: "tracker";
  /** Last gameweek of the season (the x axis runs 0 to stop). */
  stop: number;
  /** Chart height in site pixels (default 200). */
  height?: number;
  /** Top of the y axis, in league points. */
  top: number;
  /** Per gameweek 1..stop: the four band edges in points, bottom to top (forfeit|danger, danger|mid, mid|race, race|prizes). */
  edges: [number, number, number, number][];
  /** Their points after each gameweek, [0] = 0. */
  line: number[];
  /** Everyone else's, drawn faint. */
  others: number[][];
  /** The week the card is about (a marker and a bigger dot). */
  gw: number;
  /** Draw their line in "you" blue rather than the compare colour. */
  mine?: boolean;
}

/** Top 3 / mid table / bottom 4 as green-grey-red bars, each with a title and a line of explanation. */
export interface OutcomeBlock {
  kind: "outcome";
  bars: OutcomeBar[];
  /** A quiet line under the table, e.g. what each row means. */
  footnote?: string;
}

export interface OutcomeBar {
  title: string;
  /** Next to the title, quieter: "the ones to go by". */
  aside?: string;
  /** One line under the title. */
  note?: string;
  top: number;
  bottom: number;
  /** The main one: thicker bar, bigger numbers. */
  main?: boolean;
}

/**
 * Leaderboard cards with a bar per row, side by side in a grid, under group
 * headings (League > Scoring). Groups flow left to right and start a new row
 * when they don't fit in what's left of the current one.
 */
export interface BoardsBlock {
  kind: "boards";
  /** Cards per row. */
  columns: number;
  groups: { title: string; boards: Board[] }[];
}

export interface Board {
  title: string;
  hint?: string;
  rows: BoardRow[];
}

export interface BoardRow {
  label: string;
  value: string;
  /** Bar length, 0 to 1. */
  fill: number;
  mine?: boolean;
}

/**
 * Blocks side by side in equal columns, each column a stack, for whole-page
 * pictures on wide cards. Columns are top aligned.
 */
export interface ColumnsBlock {
  kind: "columns";
  columns: ShareBlock[][];
  /** How wide each column is relative to the others. Equal when left out. */
  weights?: number[];
}

/** Rows of pills ("Ben -9"), each row with a label on the left: points thrown away. */
export interface PillsBlock {
  kind: "pills";
  title?: string;
  rows: { label: string; pills: { label: string; value: string; mine?: boolean }[] }[];
  tone: ShareTone;
}

/** The names a card needs, looked up by id. */
export interface ShareNames {
  league: string;
  /** Short manager names ("Ben", "Ruairi G") keyed by entry_id. */
  managers: Map<number, string>;
  /** Team names keyed by entry_id. */
  teams: Map<number, string>;
  /** Player names keyed by FPL player id. */
  players: Map<number, string>;
}

// ---------------------------------------------------------------- match result

/**
 * Where a head to head match is: being played, everyone in it has played but FPL
 * hasn't confirmed the gameweek yet, or confirmed and final.
 */
export type MatchState = "live" | "done" | "final";

const MATCH_TAGS: Record<MatchState, ShareTag> = {
  live: { text: "Live", tone: "live" },
  done: { text: "Full time", tone: "neutral" },
  final: { text: "Final", tone: "neutral" },
};

/**
 * A head to head match: both scores, who won (or is ahead) and each side's top
 * three scorers. Full lists every player instead: the XI that counts in team
 * order, then the ones who didn't count (bench, or subbed off), greyed.
 */
export function matchCard(m: LiveMatch, event: number, state: MatchState, names: ShareNames, full = false): ShareCard {
  const h = m.home?.score ?? 0;
  const a = m.away?.score ?? 0;
  const home = names.managers.get(m.homeEntry) ?? "Someone";
  const away = names.managers.get(m.awayEntry) ?? "Someone";
  const side = (entry: number, squad: LiveSquad | null, mine: number, theirs: number): VersusSide => {
    const decided = state !== "live";
    const badge: ShareTag | undefined = decided
      ? mine > theirs
        ? { text: "Won", tone: "good" }
        : mine < theirs
          ? { text: "Lost", tone: "bad" }
          : { text: "Draw", tone: "neutral" }
      : mine > theirs
        ? { text: "Ahead", tone: "good" }
        : undefined;
    return {
      name: names.managers.get(entry) ?? "Someone",
      detail: names.teams.get(entry),
      big: String(mine),
      highlight: mine > theirs,
      // Outlined until FPL confirms the gameweek, as on the site.
      badge: badge && { ...badge, outline: state !== "final" },
      note: state === "live" && squad ? (squad.toPlay > 0 ? `${squad.toPlay} still to play` : "All played") : undefined,
      rows: full
        ? everyone(squad).flatMap((p, i, all) => [
            // A "Bench" line before the first player who didn't count.
            ...(!p.counts && (i === 0 || all[i - 1].counts) ? [{ label: "Bench", tone: "neutral" as const }] : []),
            { label: names.players.get(p.element) ?? "Someone", value: String(p.points) },
          ])
        : topScorers(squad, 3).map((p) => ({ label: names.players.get(p.element) ?? "Someone", value: String(p.points) })),
      empty: "No points yet",
    };
  };
  const score = `${home} ${h}-${a} ${away}`;
  return {
    kicker: names.league,
    title: `Gameweek ${event}`,
    tag: MATCH_TAGS[state],
    blocks: [{ kind: "versus", sides: [side(m.homeEntry, m.home, h, a), side(m.awayEntry, m.away, a, h)] }],
    caption:
      state === "live"
        ? `Gameweek ${event}, live: ${score}`
        : h === a
          ? `${home} and ${away} drew ${h}-${a} in gameweek ${event}.`
          : h > a
            ? `${home} beat ${away} ${h}-${a} in gameweek ${event}.`
            : `${away} beat ${home} ${a}-${h} in gameweek ${event}.`,
    file: slug(`gw${event} ${home} v ${away}${full ? " full" : ""}`),
  };
}

/**
 * A match that hasn't kicked off: the predicted score, who should win, each
 * side's chance and the three players expected to do most. Full lists the XI.
 */
export function predictionCard(m: Pick<LiveMatch, "homeEntry" | "awayEntry">, event: number, p: Prediction, names: ShareNames, full = false): ShareCard {
  const home = names.managers.get(m.homeEntry) ?? "Someone";
  const away = names.managers.get(m.awayEntry) ?? "Someone";
  const chance = asPercents(p.chance);
  const side = (entry: number, name: string, points: number, percent: number, wins: boolean, xi: PredictedPlayer[]): VersusSide => ({
    name,
    detail: names.teams.get(entry),
    big: points.toFixed(1),
    highlight: wins,
    // Always outlined: nothing has happened yet.
    badge: { text: `${percent}% to win`, tone: wins ? "good" : "neutral", outline: true },
    rows: (full ? xi : [...xi].sort((a, b) => b.points - a.points).slice(0, 3)).map((x) => ({
      label: names.players.get(x.element) ?? "Someone",
      value: x.points.toFixed(1),
    })),
  });
  const winner = p.winner === null ? null : p.winner === "home" ? home : away;
  const score = `${home} ${p.home.toFixed(1)}-${p.away.toFixed(1)} ${away}`;
  return {
    kicker: names.league,
    title: `Gameweek ${event}`,
    subtitle: winner === null ? "Too close to call" : `Predicted winner: ${winner}`,
    tag: { text: "Prediction", tone: "neutral" },
    blocks: [
      {
        kind: "versus",
        sides: [
          side(m.homeEntry, home, p.home, chance.home, p.winner === "home", p.homeXi),
          side(m.awayEntry, away, p.away, chance.away, p.winner === "away", p.awayXi),
        ],
      },
    ],
    caption: `Gameweek ${event} prediction: ${score}.`,
    file: slug(`gw${event} prediction ${home} v ${away}${full ? " full" : ""}`),
  };
}

/** Every player in a squad: those who count in team order, then the rest in bench order. */
function everyone(squad: LiveSquad | null): LiveSquad["players"] {
  if (!squad) return [];
  return [...squad.players].sort((a, b) => Number(b.counts) - Number(a.counts) || a.slot - b.slot);
}

/** The players who scored most in the XI that counts. Nobody on nil or less. */
export function topScorers(squad: LiveSquad | null, n: number): { element: number; points: number }[] {
  if (!squad) return [];
  return squad.players
    .filter((p) => p.counts && p.points > 0)
    .sort((a, b) => b.points - a.points || a.slot - b.slot)
    .slice(0, n);
}

// ---------------------------------------------------------------- trade verdict

/** One trade: who got whom, what each side has scored since, and who's ahead. */
export function tradeCard(v: TradeVerdict, names: ShareNames): ShareCard {
  const who = (s: TradeSide) => names.managers.get(s.entryId) ?? "Someone";
  const date = new Date(v.time).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const winner = v.winner === null ? null : (names.managers.get(v.winner) ?? "Someone");
  const verdict = v.pending ? "Too early to call" : winner === null ? "Level so far" : `${winner} +${v.margin}`;
  const side = (s: TradeSide): VersusSide => ({
    name: who(s),
    detail: "got",
    big: v.pending ? undefined : String(Math.round(s.total)),
    bigLabel: v.pending ? undefined : Math.round(s.total) === 1 ? "point" : "points",
    highlight: !v.pending && v.winner === s.entryId,
    rows: s.received.map((p) => ({
      label: names.players.get(p.element) ?? "Someone",
      value: v.pending ? undefined : String(Math.round(p.value)),
    })),
  });
  const pair = `${who(v.offerer)} and ${who(v.receiver)}`;
  return {
    kicker: `${names.league} · Trade verdict`,
    title: verdict,
    subtitle: `${pair} · gameweek ${v.event} · ${date}`,
    blocks: [{ kind: "versus", sides: [side(v.offerer), side(v.receiver)] }],
    caption: `${pair}'s gameweek ${v.event} trade: ${winner === null || v.pending ? verdict.toLowerCase() : `${verdict} so far`}.`,
    file: slug(`trade gw${v.event} ${who(v.offerer)} ${who(v.receiver)}`),
  };
}

// ---------------------------------------------------------------- weekly recap

/** Awards on a recap picture. The rest are on the site; the picture stays phone-sized. */
const RECAP_AWARDS = 6;

/** A gameweek's recap: the headline, every result and the top awards (full: every headline and award). */
export function recapCard(event: number, matches: RecapMatch[], words: RecapWords, names: ShareNames, full = false): ShareCard {
  const who = (id: number) => names.managers.get(id) ?? "Someone";
  const lead = words.headlines[0];
  // The big line only fits a few words, so it's the week's top score; the sentences go under it.
  const top = words.awards.find((a) => a.id === "top");
  const detail = words.headlines.slice(0, full ? undefined : 2).join(" ") || undefined;
  return {
    kicker: `${names.league} · Recap`,
    title: `Gameweek ${event}`,
    blocks: [
      ...(top ? [{ kind: "headline" as const, text: `${listNames(top.entryIds, false, who)} · ${top.stat}`, tone: "good" as const, detail }] : []),
      {
        kind: "lines",
        title: "Results",
        rows: matches.map((m) => {
          const [a, b] = m.winner === m.away ? [m.away, m.home] : [m.home, m.away];
          const [sa, sb] = a === m.home ? [m.homeScore, m.awayScore] : [m.awayScore, m.homeScore];
          return { label: `${who(a)} ${m.winner === null ? "drew with" : "beat"} ${who(b)}`, value: `${sa}-${sb}` };
        }),
      },
      {
        kind: "lines",
        title: "Awards",
        rows: words.awards.slice(0, full ? undefined : RECAP_AWARDS).map((a) => ({
          label: `${a.title}: ${listNames(a.entryIds, a.versus ?? false, who)}`,
          value: a.stat,
          tone: a.tone,
        })),
      },
    ],
    caption: `Gameweek ${event} recap. ${lead ?? ""}`.trim(),
    file: slug(`recap gw${event}${full ? " full" : ""}`),
  };
}

/** "Joe", "Ross and Peter", or "Daire v Mark" for an award about a match. */
function listNames(ids: number[], versus: boolean, who: (id: number) => string): string {
  if (versus) return `${who(ids[0])} v ${who(ids[1])}`;
  const all = ids.map(who);
  return all.length <= 1 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
}

// ---------------------------------------------------------------- text that fits

/**
 * The text, cut short with "…" if it's wider than `max`. `measure` gives a
 * string's width (the canvas's measureText on the site). Cuts between whole
 * characters, so an emoji or an accented letter is never split.
 */
export function trimToWidth(text: string, max: number, measure: (s: string) => number): string {
  if (measure(text) <= max) return text;
  const chars = graphemes(text);
  // The longest start that still fits with the "…" on the end.
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${chars.slice(0, mid).join("").trimEnd()}…`) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join("").trimEnd()}…`;
}

/** The text broken into lines no wider than `max`, at most `maxLines` of them (the last cut short with "…"). */
export function wrapToWidth(text: string, max: number, measure: (s: string) => number, maxLines = 3): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const [i, word] of words.entries()) {
    const next = line ? `${line} ${word}` : word;
    if (!line || measure(next) <= max) {
      line = next;
      continue;
    }
    // Out of lines: the rest goes on the last one, cut short.
    if (lines.length === maxLines - 1) return [...lines, trimToWidth(`${line} ${words.slice(i).join(" ")}`, max, measure)];
    lines.push(trimToWidth(line, max, measure));
    line = word;
  }
  if (line) lines.push(trimToWidth(line, max, measure));
  return lines;
}

function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].map((s) => s.segment);
  }
  return Array.from(text);
}

/** "gw7 Ruairi M v Adam" -> "gw7-ruairi-m-v-adam", safe for a file name. */
export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "drafty-in-here"
  );
}
