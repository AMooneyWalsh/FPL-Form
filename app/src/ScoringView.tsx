import { useMemo, useState } from "react";
import { rankBy, scoringTable, type Position, type ScoringRow, type ScoringStat } from "../../shared/scoring";
import type { Board as ShareBoard, ShareBlock, TableRow } from "../../shared/share";
import { Explainer, MissingWeeks, Manager, OnThisPage, SectionHead } from "./bits";
import type { LeagueData } from "./data";
import { usePointsBreakdowns } from "./points";
import { PageShare, ShareButton } from "./ShareButton";
import { linesRows, sectionCard, who } from "./shareCards";
import { pts } from "../../shared/words";

interface Board {
  key: string;
  /** The points this board ranks by. */
  get: (r: ScoringRow) => number;
  title: string;
  hint: string;
  /** Shorter words for the share picture, where the cards are narrow. */
  short?: string;
  shortTitle?: string;
  /** The small line under the points, e.g. "12 goals". Left out where it adds nothing. */
  count?: (r: ScoringRow) => string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A board for one scoring action. */
function action(
  stat: ScoringStat,
  o: Omit<Board, "key" | "get" | "count"> & { count?: (n: number) => string },
): Board {
  const { count, ...rest } = o;
  return { ...rest, key: stat, get: (r) => r.stats[stat].points, count: count && ((r) => count(r.stats[stat].count)) };
}

/** A board for one position. */
function position(pos: Position, title: string, hint: string, short: string): Board {
  return { key: pos, title, hint, short, get: (r) => r.byPosition[pos] };
}

/** Highest first; ties in a steady order. */
function rank(rows: ScoringRow[], get: (r: ScoringRow) => number): ScoringRow[] {
  return [...rows].sort((a, b) => get(b) - get(a) || a.entryId - b.entryId);
}

const GROUPS: { title: string; boards: Board[] }[] = [
  {
    title: "Attack",
    boards: [
      action("goals_scored", { shortTitle: "Goals", title: "Most goals", hint: "Points from goals scored", count: (n) => plural(n, "goal") }),
      action("assists", { shortTitle: "Assists", title: "Most assists", hint: "Points from assists", count: (n) => plural(n, "assist") }),
    ],
  },
  {
    title: "Defence",
    boards: [
      action("clean_sheets", { shortTitle: "Clean sheets", title: "Most clean sheets", hint: "Points from clean sheets", count: (n) => plural(n, "clean sheet") }),
      action("saves", { shortTitle: "Saves", title: "Most saves", hint: "A point for every 3 saves", count: (n) => plural(n, "save") }),
      action("penalties_saved", { title: "Penalty saves", hint: "5 points a save", count: (n) => plural(n, "save") }),
      action("defensive_contribution", { shortTitle: "Defending", title: "Defensive contributions", hint: "2 points each time a player hits the target", short: "Defensive contributions" }),
    ],
  },
  {
    title: "By position",
    boards: [
      position("GKP", "Goalkeepers", "All points from keepers who played", "Points from keepers"),
      position("DEF", "Defenders", "All points from defenders who played", "Points from defenders"),
      position("MID", "Midfielders", "All points from midfielders who played", "Points from midfielders"),
      position("FWD", "Forwards", "All points from forwards who played", "Points from forwards"),
    ],
  },
  {
    title: "Overall",
    boards: [
      action("minutes", { shortTitle: "Minutes played", title: "Most minutes played", hint: "Points for playing (1 under 60 minutes, 2 for 60+)", short: "Points from minutes" }),
      action("bonus", { shortTitle: "Bonus points", title: "Most bonus points", hint: "Bonus points earned" }),
    ],
  },
];

const LOSSES: { stat: ScoringStat; title: string; count: (n: number) => string }[] = [
  { stat: "goals_conceded", title: "Goals conceded", count: (n) => plural(n, "goal") + " let in" },
  { stat: "yellow_cards", title: "Yellow cards", count: (n) => plural(n, "yellow") },
  { stat: "red_cards", title: "Red cards", count: (n) => plural(n, "red") },
  { stat: "own_goals", title: "Own goals", count: (n) => plural(n, "own goal") },
  { stat: "penalties_missed", title: "Penalties missed", count: (n) => plural(n, "miss", "misses") },
];

/** How many rows a leaderboard shows before "Show all". */
const TOP = 5;

export function ScoringView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const breakdowns = usePointsBreakdowns(data.seasons.lastEvent);
  const rows = useMemo(
    () => (breakdowns.status === "ready" ? scoringTable(data.seasons.gameweeks, breakdowns.value.weeks, (el) => data.players.get(el)?.position) : []),
    [data, breakdowns],
  );

  if (data.seasons.lastEvent === 0) return <p className="hint">Nothing to show until the first gameweek starts.</p>;
  if (breakdowns.status === "loading") return <p className="hint">Loading every gameweek's points…</p>;
  if (breakdowns.status === "error") return <p className="notice error">{breakdowns.message}</p>;

  const upTo = data.inProgress ? `to GW${data.seasons.lastEvent} so far` : `to GW${data.seasons.lastEvent}`;
  return (
    <>
      <MissingWeeks weeks={breakdowns.value.missing} />
      <OnThisPage />
      <PageShare what="every scoring leaderboard" card={() => pagePhoneCard(data, rows, myTeam, upTo)} full={() => wholeCard(data, rows, myTeam, upTo)} />
      <section>
        <SectionHead title="Points by action" />
        <p className="hint">Where everyone's points came from this season, {upTo}.</p>
        <Explainer>
          <p>
            Only players who counted are included: the starting XI after any auto-subs. Bench points don't count, so every
            manager's numbers add up to their real scores.
          </p>
          <p>The big number is points. The small one under it is how many times it happened, where that helps.</p>
        </Explainer>
      </section>
      {GROUPS.map((g) => (
        <section key={g.title}>
          <SectionHead title={g.title}>
            <ShareButton what={`the ${g.title.toLowerCase()} leaderboards`} card={() => groupCard(data, rows, myTeam, g, upTo)}
              full={() => wholeCard(data, rows, myTeam, upTo, g)}
            />
          </SectionHead>
          <div className="two-col">
            {g.boards.map((b) => (
              <Leaderboard key={b.key} board={b} rows={rows} data={data} myTeam={myTeam} />
            ))}
          </div>
        </section>
      ))}
      <section>
        <SectionHead title="Points thrown away">
          <ShareButton what="the points thrown away" card={() => lossesCard(data, rows, myTeam, upTo)}
            full={() => lossesFullCard(data, rows, myTeam, upTo)}
          />
        </SectionHead>
        <p className="hint">Minus points from goals conceded and discipline, worst first.</p>
        <div className="card">
          {LOSSES.map((l) => {
            const ranked = rankBy(rows, l.stat).filter((r) => r.stats[l.stat].points < 0);
            return (
              <div key={l.stat} className="loss-group">
                <h3 className="card-title">{l.title}</h3>
                {ranked.length === 0 ? (
                  <p className="hint">Nobody yet.</p>
                ) : (
                  <ul className="plain loss-pills">
                    {ranked.map((r) => (
                      <li
                        key={r.entryId}
                        className={r.entryId === myTeam ? "loss-pill is-mine" : "loss-pill"}
                        title={l.count(r.stats[l.stat].count)}
                      >
                        <Manager id={r.entryId} data={data} mine={myTeam} /> <span className="pts-neg">{r.stats[l.stat].points}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

function Leaderboard({ board, rows, data, myTeam }: { board: Board; rows: ScoringRow[]; data: LeagueData; myTeam: number | null }) {
  const [all, setAll] = useState(false);
  const ranked = rank(rows, board.get);
  const max = Math.max(1, ...ranked.map(board.get));
  // Top five, plus your own row so you can always see where you are.
  const shown = all ? ranked : ranked.filter((r, i) => i < TOP || r.entryId === myTeam);
  return (
    <div className="card lb-card">
      <h3 className="card-title">{board.title}</h3>
      <p className="hint lb-hint">{board.hint}</p>
      <ol className="plain lb-list">
        {shown.map((r) => {
          const points = board.get(r);
          // Level on points is level on place.
          const place = ranked.filter((x) => board.get(x) > points).length + 1;
          return (
            <li key={r.entryId} className={r.entryId === myTeam ? "lb-row is-mine" : "lb-row"}>
              <span className="lb-place">{place}</span>
              <span className="lb-name">
                <Manager id={r.entryId} data={data} mine={myTeam} />
              </span>
              <span className="lb-track" aria-hidden="true">
                <span className="lb-fill" style={{ width: `${(Math.max(0, points) / max) * 100}%` }} />
              </span>
              <span className="lb-value">
                <strong>{points}</strong>
                {board.count && <span className="lb-count">{board.count(r)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {ranked.length > TOP && (
        <button type="button" className="link lb-more" onClick={() => setAll(!all)}>
          {all ? `Show top ${TOP}` : `Show all ${ranked.length}`}
        </button>
      )}
    </div>
  );
}

/**
 * The whole tab as one wide picture: every leaderboard in full, then the points
 * thrown away. Given a group, just that group's boards in full.
 */
function wholeCard(data: LeagueData, rows: ScoringRow[], myTeam: number | null, upTo: string, only?: (typeof GROUPS)[number]) {
  const board = (b: Board): ShareBoard => {
    const ranked = rank(rows, b.get);
    const max = Math.max(1, ...ranked.map(b.get));
    return {
      title: b.shortTitle ?? b.title,
      hint: b.short ?? b.hint,
      rows: ranked.map((r) => ({
        label: who(data, r.entryId),
        value: String(b.get(r)),
        fill: Math.max(0, b.get(r)) / max,
        mine: r.entryId === myTeam,
      })),
    };
  };
  // Attack and Overall share the first row, so the four-board groups get a row each.
  const order = ["Attack", "Overall", "Defence", "By position"].map((t) => GROUPS.find((g) => g.title === t)!);
  const goals = rankBy(rows, "goals_scored")[0];
  if (only) {
    const leader = rank(rows, only.boards[0].get)[0];
    return sectionCard(data, {
      title: only.title === "By position" ? "Points by position" : `Points by action: ${only.title.toLowerCase()}`,
      subtitle: `Every manager, this season, ${upTo}`,
      wide: true,
      blocks: [{ kind: "boards", columns: only.boards.length, groups: [{ title: only.title, boards: only.boards.map(board) }] }],
      caption: leader ? `${only.boards[0].title}: ${who(data, leader.entryId)} with ${only.boards[0].get(leader)} points.` : only.title,
      file: `scoring-${only.title}-full`,
    });
  }
  return sectionCard(data, {
    title: "Top managers by action",
    subtitle: `Where everyone's points came from this season, ${upTo}`,
    wide: true,
    blocks: [
      { kind: "boards", columns: 4, groups: order.map((g) => ({ title: g.title, boards: g.boards.map(board) })) },
      lossesPills(data, rows, myTeam),
    ],
    caption: goals
      ? `Points by action this season: ${who(data, goals.entryId)} top for goals with ${goals.stats.goals_scored.points} points.`
      : "Points by action this season.",
    file: "scoring-all",
  });
}

function groupCard(data: LeagueData, rows: ScoringRow[], myTeam: number | null, g: (typeof GROUPS)[number], upTo: string) {
  const first = g.boards[0];
  const leader = rank(rows, first.get)[0];
  return sectionCard(data, {
    title: g.title === "By position" ? "Points by position" : `Points by action: ${g.title.toLowerCase()}`,
    subtitle: `This season, ${upTo}`,
    blocks: g.boards.map((b) => ({
      kind: "lines" as const,
      title: b.title,
      rows: linesRows(
        rank(rows, b.get)
          .slice(0, TOP)
          .map((r) => ({ id: r.entryId, label: who(data, r.entryId), value: pts(b.get(r)) })),
        myTeam,
      ),
    })),
    caption: leader ? `${first.title}: ${who(data, leader.entryId)} with ${first.get(leader)} points.` : g.title,
    file: `scoring-${g.title}`,
  });
}

function lossesCard(data: LeagueData, rows: ScoringRow[], myTeam: number | null, upTo: string) {
  return sectionCard(data, {
    title: "Where points were thrown away",
    subtitle: `This season, ${upTo}`,
    blocks: LOSSES.map((l) => ({
      kind: "lines" as const,
      title: l.title,
      rows: linesRows(
        rankBy(rows, l.stat)
          .filter((r) => r.stats[l.stat].points < 0)
          .slice(0, 3)
          .map((r) => ({ id: r.entryId, label: who(data, r.entryId), value: String(r.stats[l.stat].points), tone: "bad" as const })),
        myTeam,
      ),
    })).filter((b) => b.rows.length > 0),
    caption: "Points thrown away this season.",
    file: "scoring-thrown-away",
  });
}

/** Every minus point, as rows of pills. */
function lossesPills(data: LeagueData, rows: ScoringRow[], myTeam: number | null): ShareBlock {
  return {
    kind: "pills",
    title: "Points thrown away",
    tone: "bad",
    rows: LOSSES.map((l) => ({
      label: l.title,
      pills: rankBy(rows, l.stat)
        .filter((r) => r.stats[l.stat].points < 0)
        .map((r) => ({ label: who(data, r.entryId), value: String(r.stats[l.stat].points), mine: r.entryId === myTeam })),
    })).filter((r) => r.pills.length > 0),
  };
}

function lossesFullCard(data: LeagueData, rows: ScoringRow[], myTeam: number | null, upTo: string) {
  return sectionCard(data, {
    title: "Where points were thrown away",
    subtitle: `Every manager, this season, ${upTo}`,
    wide: true,
    blocks: [{ ...lossesPills(data, rows, myTeam), title: undefined } as ShareBlock],
    caption: "Points thrown away this season.",
    file: "scoring-thrown-away-full",
  });
}

/**
 * The whole tab on a phone-shaped card: one row per board with the leader and
 * points, the next two under the name. Then the same for the points thrown away.
 */
function pagePhoneCard(data: LeagueData, rows: ScoringRow[], myTeam: number | null, upTo: string) {
  const goals = rankBy(rows, "goals_scored")[0];
  const row = (title: string, ranked: { id: number; n: number }[], tone?: "bad"): TableRow | null => {
    const shown = ranked.filter((r) => r.n !== 0).slice(0, 3);
    if (shown.length === 0) return null;
    const [first, ...next] = shown;
    return {
      mine: first.id === myTeam,
      cells: [
        { text: title, sub: next.length ? `then ${next.map((r) => `${who(data, r.id)} ${r.n}`).join(", ")}` : undefined },
        who(data, first.id),
        { text: String(first.n), tone },
      ],
    };
  };
  const boards = GROUPS.flatMap((g) => g.boards).map((b) =>
    row(b.shortTitle ?? b.title, rank(rows, b.get).map((r) => ({ id: r.entryId, n: b.get(r) }))),
  );
  const losses = LOSSES.map((l) =>
    row(l.title, rankBy(rows, l.stat).map((r) => ({ id: r.entryId, n: r.stats[l.stat].points })), "bad"),
  );
  const ok = (r: TableRow | null): r is TableRow => r !== null;
  return sectionCard(data, {
    title: "Points by action",
    subtitle: `Top of every board, ${upTo}`,
    blocks: [
      { kind: "table", title: "Most points from", columns: ["", "Top", "Pts"], rows: boards.filter(ok) },
      { kind: "table", title: "Most points thrown away", columns: ["", "Worst", "Pts"], rows: losses.filter(ok) },
    ],
    caption: goals
      ? `Points by action this season: ${who(data, goals.entryId)} top for goals with ${goals.stats.goals_scored.points} points.`
      : "Points by action this season.",
    file: "scoring-phone",
  });
}
