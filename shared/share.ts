// Share cards: the pictures someone posts in the league chat (a match result, a
// trade verdict, a manager card). This file decides the words and numbers on
// them; app/src/share.ts draws them. See docs/share-cards.md.

import type { Fact } from "./matchstory";
import type { LiveMatch, LivePlayer, LiveSquad, PlayerStatus } from "./live";
import type { TradeSide, TradeVerdict } from "./moves";
import { POSITIONS, type Position } from "./scoring";
import type { PredictedPlayer, Prediction } from "./predict";
import { listOf, type RecapMatch, type RecapWords } from "./recap";
import { asPercents, type WinChance } from "./winchance";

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
  | ColumnsBlock
  | PitchBlock
  | ScoreboardBlock
  | SquadsBlock
  | BattleBlock
  | FactsBlock
  | ScoresBlock;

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
  /** Quieter, after the label: who owns the player. */
  detail?: string;
  /** A player's shirt before the label. */
  shirt?: PlayerShirt;
  tone?: ShareTone;
  /** The viewer's own team: picked out in purple, as on the site. */
  mine?: boolean;
}

/** Where a player's gameweek is, as the pitch shows it. */
export type PitchState = "playing" | "played" | "waiting" | "bench" | "off";

export const PITCH_LABELS: Record<PitchState, string> = {
  playing: "Playing",
  bench: "On the bench",
  played: "Played",
  waiting: "To play",
  off: "Didn't play",
};

export function pitchState(status: PlayerStatus): PitchState {
  if (status === "playing" || status === "played") return status;
  if (status === "to-play") return "waiting";
  return status === "on-bench" ? "bench" : "off";
}

/** The states on a pitch, in a fixed order, for the key under it. */
export function pitchKey(states: (PitchState | undefined)[]): PitchState[] {
  return (Object.keys(PITCH_LABELS) as PitchState[]).filter((s) => states.includes(s));
}

/** A shirt picture, and the club's letters to draw if it doesn't load. */
export interface PlayerShirt {
  src: string;
  club: string;
}

/** A player in a match: shirt, name, points and (small) expected points. */
export interface CardPlayer {
  name: string;
  shirt?: PlayerShirt;
  value: string;
  /** Expected points, next to the real ones. */
  xp?: string;
  /** Small, under the name, in place of the points: "Sat 15:00 v CHE". */
  note?: string;
  /** Left out on a prediction: nobody has played. */
  state?: PitchState;
}

/** The top of every match picture: both sides, the score, and how it stands. */
export interface ScoreboardBlock {
  kind: "scoreboard";
  sides: [ScoreboardSide, ScoreboardSide];
  /** 0 or 1: the side in front, whose score stands out. Null when level. */
  leader: 0 | 1 | null;
  /** "Daire leads by 2", "Michael won by 14". */
  summary: string;
  /** Expected points, under the score. */
  xp?: [string, string];
  /** Whole percentages, drawn as a bar. */
  chance?: { home: number; draw: number; away: number };
}

export interface ScoreboardSide {
  name: string;
  team?: string;
  /** "1st · 12-1-6". */
  record?: string;
  score: string;
  /** "9 to play". */
  note?: string;
}

/** Both sides' players in two columns, with the bench under them on the full picture. */
export interface SquadsBlock {
  kind: "squads";
  title?: string;
  sides: [CardPlayer[], CardPlayer[]];
  bench?: [CardPlayer[], CardPlayer[]];
  /** The points are expected ones, as nothing has been played. */
  predicted?: boolean;
  /** Under each list: everyone there wasn't room for. */
  more?: [string, string];
  /** Said for a side with no players. Default "Nobody yet". */
  empty?: string;
  /** Say what xP stands for. Once a picture is enough. */
  explain?: boolean;
}

/** A few short lines, each with what it's about in front: "Star", "Last met". */
export interface FactsBlock {
  kind: "facts";
  title: string;
  facts: Fact[];
}

/** Every match of a gameweek, one to a row. */
export interface ScoresBlock {
  kind: "scores";
  rows: {
    names: [string, string];
    scores: [string, string];
    leader: 0 | 1 | null;
    /** Under each name: "9 to play", "79%". */
    notes?: [string, string];
    /** Whole percentages, drawn as a thin bar. */
    chance?: { home: number; draw: number; away: number };
    mine?: boolean;
  }[];
}

/** Position by position, as bars out from the middle. A mark shows what was expected. */
export interface BattleBlock {
  kind: "battle";
  title: string;
  rows: { label: string; values: [number, number]; expected?: [number, number] }[];
  decimals: number;
}

/** Two XIs on a pitch, home from the top down and away from the bottom up. */
export interface PitchBlock {
  kind: "pitch";
  names: [string, string];
  /** Each side's keeper, defenders, midfielders and forwards. */
  sides: [CardPlayer[][], CardPlayer[][]];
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
  /** Each player's shirt and position, keyed by FPL player id. */
  looks?: Map<number, PlayerShirt & { position: Position }>;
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

/** The three pictures of a match. Each starts with the same scoreboard. */
export type MatchView = "phone" | "full" | "pitch";

export interface MatchOptions {
  view?: MatchView;
  /** A player's expected points at the deadline, if they were saved. */
  xp?: ((p: LivePlayer) => number) | null;
  /** Each side's chance of winning, while it can still change. */
  chance?: WinChance | null;
  /** "1st · 12-1-6" for a manager. */
  record?: (entry: number) => string | undefined;
  /** What's worth saying at this point in the gameweek (matchstory.ts), most telling first. */
  facts?: Fact[];
  /** A player's next match still to start: when (for sorting) and how to say it. */
  nextGame?: (p: LivePlayer) => { at: string; text: string } | null;
  /** "First kick-off Sat 3 Jan, 12:30". */
  subtitle?: string;
}

/** A player with the numbers behind his row, for sorting and adding up. */
interface Entrant {
  position: Position;
  points: number;
  expected?: number;
  /** His next kick-off, if he has one to come. */
  at?: string;
  row: CardPlayer;
}

const KEY_PLAYERS = 5;
const POSITION_LABELS: Record<Position, string> = { GKP: "Keeper", DEF: "Defence", MID: "Midfield", FWD: "Attack" };

const sum = (ns: number[]) => ns.reduce((n, x) => n + x, 0);

/** Most points first, then whoever is expected to do most. */
function keyPlayers(list: Entrant[], n: number): Entrant[] {
  return [...list].sort((a, b) => b.points - a.points || (b.expected ?? 0) - (a.expected ?? 0)).slice(0, n);
}

type Moment = "before" | "during" | "after";

const STORY_TITLES: Record<Moment, string> = { before: "The match-up", during: "How it stands", after: "How it was won" };
/** Facts that fit a phone picture. The full one has them all. */
const PHONE_FACTS = 4;
/** Players listed with a shirt under "Still to play" on a phone picture. The rest are named below. */
const NEXT_PLAYERS = 5;

/**
 * What goes under the scoreboard. A pitch is always both XIs. The other two
 * follow the gameweek: before it, the match-up and who to watch; during it,
 * who's on now and who's left; after it, how it was won and who by.
 */
function blocksFor(
  view: MatchView,
  moment: Moment,
  teams: [string, string],
  sides: [Entrant[], Entrant[]],
  bench: [Entrant[], Entrant[]] | undefined,
  battle: BattleBlock,
  facts: Fact[] = [],
): ShareBlock[] {
  const rows = (list: Entrant[]) => list.map((p) => p.row);
  const predicted = moment === "before";
  if (view === "pitch") {
    const lines = (list: Entrant[]) => POSITIONS.map((pos) => rows(list.filter((p) => p.position === pos)));
    return [{ kind: "pitch", names: teams, sides: [lines(sides[0]), lines(sides[1])] }];
  }
  const story = (list: Fact[]): ShareBlock[] => (list.length > 0 ? [{ kind: "facts", title: STORY_TITLES[moment], facts: list }] : []);
  if (view === "full") return [...story(facts), { kind: "squads", sides: [rows(sides[0]), rows(sides[1])], bench: bench && [rows(bench[0]), rows(bench[1])], predicted }, battle];
  const top = story(facts.slice(0, PHONE_FACTS));
  const pair = (title: string, pick: (list: Entrant[]) => Entrant[]): ShareBlock[] => {
    const both: [CardPlayer[], CardPlayer[]] = [rows(pick(sides[0])), rows(pick(sides[1]))];
    return both[0].length + both[1].length > 0 ? [{ kind: "squads", title, sides: both, predicted }] : [];
  };
  if (moment !== "during") return [...top, ...pair(predicted ? "Ones to watch" : "Top scorers", (l) => keyPlayers(l, KEY_PLAYERS)), battle];
  const on = (p: Entrant) => p.row.state === "playing" || (p.row.state === "bench" && !p.at);
  const left = (p: Entrant) => !on(p) && (p.row.state === "waiting" || p.row.state === "bench");
  // Next to kick off first, then whoever is expected to do most.
  const queue = (l: Entrant[]) => l.filter(left).sort((a, b) => (a.at ?? "9").localeCompare(b.at ?? "9") || (b.expected ?? 0) - (a.expected ?? 0));
  const rest = (l: Entrant[]) => {
    const names = queue(l).slice(NEXT_PLAYERS).map((p) => p.row.name);
    return names.length > 0 ? `Then ${listOf(names)}` : "";
  };
  return [
    ...top,
    ...pair("On now", (l) => keyPlayers(l.filter(on), 11)).map((b) => ({ ...b, empty: "Nobody on right now" })),
    ...pair("Still to play", (l) => queue(l).slice(0, NEXT_PLAYERS)).map((b) => ({ ...b, more: [rest(sides[0]), rest(sides[1])] as [string, string] })),
    ...pair("Done", (l) => keyPlayers(l.filter((p) => !on(p) && !left(p)), 4)),
  ];
}

const matchBlocks = (...args: Parameters<typeof blocksFor>) => explainOnce(blocksFor(...args));

const fileEnd = (view: MatchView) => (view === "phone" ? "" : ` ${view}`);

/**
 * A head to head match that has started: the score, who's in front and by how
 * much, then the key players (phone), everyone (full) or both XIs on a pitch.
 */
export function matchCard(m: LiveMatch, event: number, state: MatchState, names: ShareNames, o: MatchOptions = {}): ShareCard {
  const view = o.view ?? "phone";
  const h = m.home?.score ?? 0;
  const a = m.away?.score ?? 0;
  const home = names.managers.get(m.homeEntry) ?? "Someone";
  const away = names.managers.get(m.awayEntry) ?? "Someone";
  const live = state === "live";
  const entrant = (p: LivePlayer): Entrant => {
    const expected = o.xp?.(p);
    const look = names.looks?.get(p.element);
    const game = (p.status === "to-play" || p.status === "on-bench") && p.points === 0 ? o.nextGame?.(p) : null;
    return {
      at: game?.at,
      position: p.position,
      points: p.points,
      expected,
      row: {
        name: names.players.get(p.element) ?? "Someone",
        shirt: look && { src: look.src, club: look.club },
        value: p.status === "to-play" && p.points === 0 ? "–" : String(p.points),
        xp: expected?.toFixed(1),
        note: game ? `${p.status === "on-bench" ? "Bench, " : ""}${game.text}` : undefined,
        state: pitchState(p.status),
      },
    };
  };
  const pick = (squad: LiveSquad | null, counts: boolean) => everyone(squad).filter((p) => p.counts === counts);
  const side = (entry: number, name: string, squad: LiveSquad | null, score: number): ScoreboardSide => ({
    name,
    team: names.teams.get(entry),
    record: o.record?.(entry),
    score: String(score),
    note: live && squad ? stillGoing(squad) : undefined,
  });
  const byPosition = (squad: LiveSquad | null, pos: Position) => sum(pick(squad, true).filter((p) => p.position === pos).map((p) => p.points));
  // Expected points are for the XI that was picked, before any subs.
  const expectedAt = (squad: LiveSquad | null, pos: Position) => sum((squad?.players ?? []).filter((p) => p.slot <= 11 && p.position === pos).map((p) => o.xp?.(p) ?? 0));
  const score = `${home} ${h}-${a} ${away}`;
  return {
    kicker: names.league,
    title: `Gameweek ${event}`,
    tag: MATCH_TAGS[state],
    blocks: [
      {
        kind: "scoreboard",
        sides: [side(m.homeEntry, home, m.home, h), side(m.awayEntry, away, m.away, a)],
        leader: h === a ? null : h > a ? 0 : 1,
        summary: matchSummary(m, home, away, !live, o.chance),
        xp: o.xp && m.home && m.away ? [expectedTotal(m.home, o.xp).toFixed(1), expectedTotal(m.away, o.xp).toFixed(1)] : undefined,
        chance: o.chance ? asPercents(o.chance) : undefined,
      },
      ...matchBlocks(
        view,
        live ? "during" : "after",
        [home, away],
        [pick(m.home, true).map(entrant), pick(m.away, true).map(entrant)],
        [pick(m.home, false).map(entrant), pick(m.away, false).map(entrant)],
        {
          kind: "battle",
          title: "Position by position",
          decimals: 0,
          rows: POSITIONS.map((pos) => ({
            label: POSITION_LABELS[pos],
            values: [byPosition(m.home, pos), byPosition(m.away, pos)],
            expected: o.xp ? [expectedAt(m.home, pos), expectedAt(m.away, pos)] : undefined,
          })),
        },
        o.facts,
      ),
    ],
    caption: live
      ? `Gameweek ${event}, live: ${score}${m.home && m.away ? `. Still to play: ${home} ${m.home.toPlay}, ${away} ${m.away.toPlay}` : ""}.`
      : h === a
        ? `${home} and ${away} drew ${h}-${a} in gameweek ${event}.`
        : h > a
          ? `${home} beat ${away} ${h}-${a} in gameweek ${event}.`
          : `${away} beat ${home} ${a}-${h} in gameweek ${event}.`,
    file: slug(`gw${event} ${home} v ${away}${fileEnd(view)}`),
  };
}

/** "2 playing, 9 to play". */
export function stillGoing(s: LiveSquad): string {
  const playing = s.players.filter((p) => p.counts && p.status === "playing").length;
  const bench = s.players.filter((p) => p.counts && p.status === "on-bench").length;
  const parts = [playing > 0 && `${playing} playing`, s.toPlay > 0 && `${s.toPlay} to play`].filter(Boolean);
  if (parts.length > 0) return parts.join(", ");
  return bench > 0 ? `${bench} on the bench` : "All played";
}

/** The match in one line: who won, or whether whoever leads is really on top. Also under the score on the site. */
export function matchSummary(m: LiveMatch, home: string, away: string, decided: boolean, chance?: WinChance | null): string {
  const [h, a] = [m.home, m.away];
  if (!h || !a) return "Level";
  if (h.score === a.score) return decided ? "A draw" : "Level";
  const homeLeads = h.score > a.score;
  const [front, back] = homeLeads ? [home, away] : [away, home];
  const [ahead, behind] = homeLeads ? [h, a] : [a, h];
  const gap = Math.abs(h.score - a.score);
  if (decided) return `${front} won by ${gap}`;
  if (chance && (homeLeads ? chance.away > chance.home : chance.home > chance.away)) return `${front} leads, but ${back} is favourite`;
  if (behind.toPlay > ahead.toPlay) return `${front} leads, but ${back} has ${behind.toPlay} to play`;
  return `${front} leads by ${gap}`;
}

/** A match that hasn't kicked off: the same pictures, with expected points for scores. */
export function predictionCard(
  m: Pick<LiveMatch, "homeEntry" | "awayEntry">,
  event: number,
  p: Prediction,
  names: ShareNames,
  o: Pick<MatchOptions, "view" | "record" | "facts" | "subtitle"> = {},
): ShareCard {
  const view = o.view ?? "phone";
  const home = names.managers.get(m.homeEntry) ?? "Someone";
  const away = names.managers.get(m.awayEntry) ?? "Someone";
  const xi = (list: PredictedPlayer[]): Entrant[] =>
    list.map((x) => {
      const look = names.looks?.get(x.element);
      return {
        position: look?.position ?? "MID",
        points: x.points,
        row: { name: names.players.get(x.element) ?? "Someone", shirt: look && { src: look.src, club: look.club }, value: x.points.toFixed(1) },
      };
    });
  const sides: [Entrant[], Entrant[]] = [xi(p.homeXi), xi(p.awayXi)];
  const at = (list: Entrant[], pos: Position) => sum(list.filter((x) => x.position === pos).map((x) => x.points));
  const winner = p.winner === null ? null : p.winner === "home" ? home : away;
  const side = (entry: number, name: string, points: number): ScoreboardSide => ({
    name,
    team: names.teams.get(entry),
    record: o.record?.(entry),
    score: points.toFixed(1),
  });
  return {
    kicker: names.league,
    title: `Gameweek ${event}`,
    subtitle: o.subtitle,
    tag: { text: "Prediction", tone: "neutral" },
    blocks: [
      {
        kind: "scoreboard",
        sides: [side(m.homeEntry, home, p.home), side(m.awayEntry, away, p.away)],
        leader: p.winner === null ? null : p.winner === "home" ? 0 : 1,
        summary: winner === null ? "Too close to call" : `${winner} to win by ${Math.abs(p.home - p.away).toFixed(1)}`,
        chance: asPercents(p.chance),
      },
      ...matchBlocks(view, "before", [home, away], sides, undefined, {
        kind: "battle",
        title: "Position by position",
        decimals: 1,
        rows: POSITIONS.map((pos) => ({ label: POSITION_LABELS[pos], values: [at(sides[0], pos), at(sides[1], pos)] })),
      }, o.facts),
    ],
    caption: winner
      ? `Gameweek ${event}: ${winner} ${asPercents(p.chance)[p.winner!]}% to beat ${winner === home ? away : home}. Predicted ${home} ${p.home.toFixed(1)}-${p.away.toFixed(1)} ${away}.`
      : `Gameweek ${event}: ${home} v ${away} is too close to call. Predicted ${p.home.toFixed(1)} each.`,
    file: slug(`gw${event} prediction ${home} v ${away}${fileEnd(view)}`),
  };
}

/** A whole gameweek on one picture: predictions before it, scores during it, results after. */
export function roundCard(event: number, moment: Moment, final: boolean, rows: ScoresBlock["rows"], facts: Fact[], league: string, subtitle?: string): ShareCard {
  const what = { before: "predictions", during: "scores", after: "results" }[moment];
  const line = (r: ScoresBlock["rows"][number]) => `${r.names[0]} ${r.scores[0]}-${r.scores[1]} ${r.names[1]}`;
  return {
    kicker: league,
    title: `Gameweek ${event} ${what}`,
    subtitle,
    tag: moment === "before" ? { text: "Prediction", tone: "neutral" } : MATCH_TAGS[moment === "during" ? "live" : final ? "final" : "done"],
    blocks: [{ kind: "scores", rows }, ...(facts.length > 0 ? [{ kind: "facts" as const, title: { before: "Worth watching", during: "So far", after: "The week" }[moment], facts }] : [])],
    caption: `Gameweek ${event} ${what}: ${rows.map(line).join(", ")}.`,
    file: slug(`gw${event} ${what}`),
  };
}

/** Spells out xP under the last list of players that uses it. */
function explainOnce(blocks: ShareBlock[]): ShareBlock[] {
  const last = blocks.map((b) => b.kind === "squads" && (b.predicted === true || b.sides.flat().some((p) => p.xp))).lastIndexOf(true);
  return blocks.map((b, i) => (i === last && b.kind === "squads" ? { ...b, explain: true } : b));
}

/** What a squad was expected to score with the XI its manager picked, before any subs. */
export function expectedTotal(squad: LiveSquad, xp: (p: LivePlayer) => number): number {
  return sum(squad.players.filter((p) => p.slot <= 11).map(xp));
}

/** Every player in a squad: those who count in team order, then the rest in bench order. */
function everyone(squad: LiveSquad | null): LiveSquad["players"] {
  if (!squad) return [];
  const place = (p: LivePlayer) => (p.counts ? POSITIONS.indexOf(p.position) * 100 : 1000) + p.slot;
  return [...squad.players].sort((a, b) => place(a) - place(b));
}

/** A player's shirt for a row, if we know his club. */
export function shirtOf(names: ShareNames, element: number): PlayerShirt | undefined {
  const look = names.looks?.get(element);
  return look && { src: look.src, club: look.club };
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
      shirt: shirtOf(names, p.element),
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
