import { useEffect, useMemo, useState } from "react";
import { rankBy, scoringTable, type PointsBreakdown, type ScoringRow, type ScoringStat } from "../../shared/scoring";
import type { Board as ShareBoard } from "../../shared/share";
import type { Envelope } from "../../shared/types";
import { onReturn, type Loadable } from "./api";
import { Explainer, Manager, SectionHead } from "./bits";
import type { LeagueData } from "./data";
import { ShareButton } from "./ShareButton";
import { linesRows, sectionCard, who } from "./shareCards";

interface Board {
  stat: ScoringStat;
  title: string;
  hint: string;
  /** Shorter words for the share picture, where the cards are narrow. */
  short?: string;
  shortTitle?: string;
  /** What the count under the points means, e.g. "12 goals". Left out where it adds nothing. */
  count?: (n: number) => string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const GROUPS: { title: string; boards: Board[] }[] = [
  {
    title: "Attack",
    boards: [
      { stat: "goals_scored", shortTitle: "Goals", title: "Most goals", hint: "Points from goals scored", count: (n) => plural(n, "goal") },
      { stat: "assists", shortTitle: "Assists", title: "Most assists", hint: "Points from assists", count: (n) => plural(n, "assist") },
    ],
  },
  {
    title: "Defence",
    boards: [
      { stat: "clean_sheets", shortTitle: "Clean sheets", title: "Most clean sheets", hint: "Points from clean sheets", count: (n) => plural(n, "clean sheet") },
      { stat: "saves", shortTitle: "Saves", title: "Most saves", hint: "A point for every 3 saves", count: (n) => plural(n, "save") },
      { stat: "penalties_saved", title: "Penalty saves", hint: "5 points a save", count: (n) => plural(n, "save") },
      { stat: "defensive_contribution", shortTitle: "Defending", title: "Defensive contributions", hint: "2 points each time a player hits the target", short: "Defensive contributions" },
    ],
  },
  {
    title: "Overall",
    boards: [
      { stat: "minutes", shortTitle: "Minutes played", title: "Most minutes played", hint: "Points for playing (1 under 60 minutes, 2 for 60+)", short: "Points from minutes" },
      { stat: "bonus", shortTitle: "Bonus points", title: "Most bonus points", hint: "Bonus points earned" },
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
    () => (breakdowns.status === "ready" ? scoringTable(data.seasons.gameweeks, breakdowns.value) : []),
    [data, breakdowns],
  );

  if (data.seasons.lastEvent === 0) return <p className="hint">Nothing to show until the first gameweek starts.</p>;
  if (breakdowns.status === "loading") return <p className="hint">Loading every gameweek's points…</p>;
  if (breakdowns.status === "error") return <p className="notice error">{breakdowns.message}</p>;

  const upTo = data.inProgress ? `to GW${data.seasons.lastEvent} so far` : `to GW${data.seasons.lastEvent}`;
  return (
    <>
      <section>
        <SectionHead title="Points by action">
          <ShareButton what="every scoring leaderboard" card={() => wholeCard(data, rows, myTeam, upTo)} />
        </SectionHead>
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
            <ShareButton what={`the ${g.title.toLowerCase()} leaderboards`} card={() => groupCard(data, rows, myTeam, g, upTo)} />
          </SectionHead>
          <div className="two-col">
            {g.boards.map((b) => (
              <Leaderboard key={b.stat} board={b} rows={rows} data={data} myTeam={myTeam} />
            ))}
          </div>
        </section>
      ))}
      <section>
        <SectionHead title="Points thrown away">
          <ShareButton what="the points thrown away" card={() => lossesCard(data, rows, myTeam, upTo)} />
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
  const ranked = rankBy(rows, board.stat);
  const max = Math.max(1, ...ranked.map((r) => r.stats[board.stat].points));
  // Top five, plus your own row so you can always see where you are.
  const shown = all ? ranked : ranked.filter((r, i) => i < TOP || r.entryId === myTeam);
  return (
    <div className="card lb-card">
      <h3 className="card-title">{board.title}</h3>
      <p className="hint lb-hint">{board.hint}</p>
      <ol className="plain lb-list">
        {shown.map((r) => {
          const s = r.stats[board.stat];
          const place = ranked.findIndex((x) => x.entryId === r.entryId) + 1;
          return (
            <li key={r.entryId} className={r.entryId === myTeam ? "lb-row is-mine" : "lb-row"}>
              <span className="lb-place">{place}</span>
              <span className="lb-name">
                <Manager id={r.entryId} data={data} mine={myTeam} />
              </span>
              <span className="lb-track" aria-hidden="true">
                <span className="lb-fill" style={{ width: `${(Math.max(0, s.points) / max) * 100}%` }} />
              </span>
              <span className="lb-value">
                <strong>{s.points}</strong>
                {board.count && <span className="lb-count">{board.count(s.count)}</span>}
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

/** The whole tab as one wide picture: every leaderboard in full, then the points thrown away. */
function wholeCard(data: LeagueData, rows: ScoringRow[], myTeam: number | null, upTo: string) {
  const board = (b: Board): ShareBoard => {
    const ranked = rankBy(rows, b.stat);
    const max = Math.max(1, ...ranked.map((r) => r.stats[b.stat].points));
    return {
      title: b.shortTitle ?? b.title,
      hint: b.short ?? b.hint,
      rows: ranked.map((r) => ({
        label: who(data, r.entryId),
        value: String(r.stats[b.stat].points),
        fill: Math.max(0, r.stats[b.stat].points) / max,
        mine: r.entryId === myTeam,
      })),
    };
  };
  // Attack and Overall share the first row, so the four defence boards get a row of their own.
  const order = ["Attack", "Overall", "Defence"].map((t) => GROUPS.find((g) => g.title === t)!);
  const goals = rankBy(rows, "goals_scored")[0];
  return sectionCard(data, {
    title: "Top managers by action",
    subtitle: `Where everyone's points came from this season, ${upTo}`,
    wide: true,
    blocks: [
      { kind: "boards", columns: 4, groups: order.map((g) => ({ title: g.title, boards: g.boards.map(board) })) },
      {
        kind: "pills",
        title: "Points thrown away",
        tone: "bad",
        rows: LOSSES.map((l) => ({
          label: l.title,
          pills: rankBy(rows, l.stat)
            .filter((r) => r.stats[l.stat].points < 0)
            .map((r) => ({ label: who(data, r.entryId), value: String(r.stats[l.stat].points), mine: r.entryId === myTeam })),
        })).filter((r) => r.pills.length > 0),
      },
    ],
    caption: goals
      ? `Points by action this season: ${who(data, goals.entryId)} top for goals with ${goals.stats.goals_scored.points} points.`
      : "Points by action this season.",
    file: "scoring-all",
  });
}

function groupCard(data: LeagueData, rows: ScoringRow[], myTeam: number | null, g: (typeof GROUPS)[number], upTo: string) {
  const first = g.boards[0];
  const leader = rankBy(rows, first.stat)[0];
  return sectionCard(data, {
    title: `Points by action: ${g.title.toLowerCase()}`,
    subtitle: `This season, ${upTo}`,
    blocks: g.boards.map((b) => ({
      kind: "lines" as const,
      title: b.title,
      rows: linesRows(
        rankBy(rows, b.stat)
          .slice(0, TOP)
          .map((r) => ({ id: r.entryId, label: who(data, r.entryId), value: `${r.stats[b.stat].points} pts` })),
        myTeam,
      ),
    })),
    caption: leader ? `${first.title}: ${who(data, leader.entryId)} with ${leader.stats[first.stat].points} points.` : g.title,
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

/**
 * Every gameweek's points by action, GW1 to the current one. Finished weeks
 * load once; the current one refreshes. A week that fails is retried.
 */
function usePointsBreakdowns(current: number): Loadable<PointsBreakdown[]> {
  const [state, setState] = useState<Loadable<PointsBreakdown[]>>({ status: "loading" });
  useEffect(() => {
    if (current < 1) return;
    let cancelled = false;
    const done = new Map<number, PointsBreakdown>();
    const get = async (n: number) => {
      const res = await fetch(`/api/points/${n}`);
      if (!res.ok) throw new Error(`Couldn't load gameweek ${n}.`);
      return ((await res.json()) as Envelope<PointsBreakdown>).data;
    };
    const load = async (refresh: boolean) => {
      const all = Array.from({ length: current }, (_, i) => i + 1);
      const wanted = refresh ? all.filter((n) => n === current || !done.has(n)) : all;
      const results = await Promise.allSettled(wanted.map(get));
      results.forEach((r) => r.status === "fulfilled" && done.set(r.value.event, r.value));
      if (cancelled) return;
      if (done.size === 0) {
        setState((s) => (s.status === "ready" ? s : { status: "error", message: "Couldn't load the points. Try again in a minute." }));
        return;
      }
      setState({ status: "ready", value: [...done.values()] });
    };
    load(false);
    const timer = window.setInterval(() => load(true), 120_000);
    const stopWatching = onReturn(() => load(true));
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stopWatching();
    };
  }, [current]);
  return state;
}
