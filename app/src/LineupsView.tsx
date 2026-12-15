import { useMemo } from "react";
import { benchBlunders, lineupTable, lineupWeeks, type LineupRow, type LineupWeek } from "../../shared/lineups";
import { lastFinishedEvent } from "../../shared/results";
import type { TableBlock } from "../../shared/share";
import { pts } from "../../shared/words";
import { Explainer, Manager, OnThisPage, PlayerName, RowNo, ScrollTable, SectionHead } from "./bits";
import type { LeagueData } from "./data";
import { PageShare, ShareButton } from "./ShareButton";
import { sectionCard, who } from "./shareCards";

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

/** Stats > Lineups: points left on the bench, against the best XI each manager could have picked. */
export function LineupsView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const last = lastFinishedEvent(data.league);
  const weeks = useMemo(
    () =>
      lineupWeeks(
        data.seasons.gameweeks.filter((g) => g.event <= last),
        (el) => data.players.get(el)?.position,
        data.rules,
      ),
    [data, last],
  );
  const rows = useMemo(() => lineupTable(weeks), [weeks]);
  const blunders = useMemo(() => benchBlunders(weeks, 10), [weeks]);
  const thisWeek = useMemo(() => weeks.filter((w) => w.event === last).sort((a, b) => b.missed - a.missed), [weeks, last]);
  const player = (id: number) => data.players.get(id)?.name ?? "Someone";

  if (rows.length === 0) return <p className="hint">No finished gameweeks yet.</p>;

  const seasonTable = (full = false): TableBlock => ({
    kind: "table",
    title: "Lineup efficiency",
    columns: full ? ["Manager", "Scored", "Best XI", "Left", "Perfect", "Score %"] : ["Manager", "Left", "Perfect", "Score %"],
    rows: rows.map((r, i) => ({
      mine: r.entryId === myTeam,
      cells: [
        `${i + 1}  ${who(data, r.entryId)}`,
        ...(full ? [String(r.scored), String(r.best)] : []),
        { text: String(r.missed), tone: r.missed > 0 ? ("bad" as const) : undefined },
        `${r.perfect}/${r.weeks}`,
        pct(r.efficiency),
      ],
    })),
    note: "Left: points the best XI from the same 15 would have added. Perfect: weeks with nothing left.",
  });
  const blunderTable = (list: LineupWeek[], title = "Bench blunders"): TableBlock => ({
    kind: "table",
    title,
    columns: ["Week", "Left"],
    rows: list.map((w) => ({
      mine: w.entryId === myTeam,
      cells: [
        { text: `GW${w.event}  ${who(data, w.entryId)}`, sub: w.shouldHavePlayed.length ? `     Benched ${w.shouldHavePlayed.map((p) => `${player(p.element)} ${p.points}`).join(", ")}` : undefined },
        { text: String(w.missed), tone: "bad" as const },
      ],
    })),
  });
  const top = rows[0];
  const caption = `Lineup efficiency to GW${last}: ${who(data, top.entryId)} best at ${pct(top.efficiency)}.`;

  return (
    <>
      <OnThisPage />
      <PageShare
        what="lineup efficiency"
        card={() =>
          sectionCard(data, {
            title: "Lineup efficiency",
            subtitle: `Season to GW${last}`,
            blocks: [seasonTable(), blunderTable(blunders.slice(0, 5))],
            caption,
            file: `lineups-gw${last}`,
          })
        }
        full={() =>
          sectionCard(data, {
            title: "Lineup efficiency",
            subtitle: `Season to GW${last}`,
            wide: true,
            blocks: [{ kind: "columns", columns: [[seasonTable(true)], [blunderTable(blunders)]] }],
            caption,
            file: `lineups-gw${last}-full`,
          })
        }
      />
      <section>
        <SectionHead title="Lineup efficiency">
          <ShareButton
            what="lineup efficiency"
            card={() => sectionCard(data, { title: "Lineup efficiency", subtitle: `Season to GW${last}`, blocks: [{ ...seasonTable(), title: undefined }], caption, file: `lineup-table-gw${last}` })}
            full={() =>
              sectionCard(data, { title: "Lineup efficiency", subtitle: `Season to GW${last}`, wide: true, blocks: [{ ...seasonTable(true), title: undefined }], caption, file: `lineup-table-gw${last}-full` })
            }
          />
        </SectionHead>
        <p className="hint">Points you scored against the best XI you could have picked from the same 15.</p>
        <Explainer>
          <p>
            After each gameweek we take your whole squad and pick the highest scoring XI that FPL would have allowed (one
            keeper, at least three defenders, two midfielders and one forward). "Left" is how many more points that XI
            would have scored than the one that counted for you, after auto-subs. Score % is what you got out of what was
            possible. It's all hindsight, so nobody gets 100%.
          </p>
        </Explainer>
        <SeasonTable rows={rows} data={data} myTeam={myTeam} />
      </section>

      {thisWeek.length > 0 && (
        <section>
          <SectionHead title={`Gameweek ${last}`} />
          <p className="hint">Who left the most on the bench last week.</p>
          <WeekList weeks={thisWeek.filter((w) => w.missed > 0)} data={data} myTeam={myTeam} showWeek={false} />
          {thisWeek.every((w) => w.missed === 0) && <p className="hint">Everyone picked their best XI. Remarkable.</p>}
        </section>
      )}

      <section>
        <SectionHead title="Bench blunders">
          {blunders.length > 0 && (
            <ShareButton
              what="the season's bench blunders"
              card={() =>
                sectionCard(data, {
                  title: "Bench blunders",
                  subtitle: `The most points left on a bench, to GW${last}`,
                  blocks: [{ ...blunderTable(blunders.slice(0, 5)), title: undefined }],
                  caption: `Biggest bench blunder: ${who(data, blunders[0].entryId)} left ${pts(blunders[0].missed)} on the bench in GW${blunders[0].event}.`,
                  file: `bench-blunders-gw${last}`,
                })
              }
              full={() =>
                sectionCard(data, {
                  title: "Bench blunders",
                  subtitle: `The most points left on a bench, to GW${last}`,
                  blocks: [{ ...blunderTable(blunders), title: undefined }],
                  caption: `Biggest bench blunder: ${who(data, blunders[0].entryId)} left ${pts(blunders[0].missed)} on the bench in GW${blunders[0].event}.`,
                  file: `bench-blunders-gw${last}-full`,
                })
              }
            />
          )}
        </SectionHead>
        <p className="hint">The most points anyone has left on their bench in a single week.</p>
        <WeekList weeks={blunders} data={data} myTeam={myTeam} showWeek />
      </section>
    </>
  );
}

function SeasonTable({ rows, data, myTeam }: { rows: LineupRow[]; data: LeagueData; myTeam: number | null }) {
  return (
    <ScrollTable>
      <table className="data">
        <thead>
          <tr>
            <th className="left">Manager</th>
            <th className="num" title="What you scored out of the best possible">
              Score %
            </th>
            <th className="num" title="Points the best XI would have added">
              Left
            </th>
            <th className="num" title="Weeks with nothing left on the bench">
              Perfect
            </th>
            <th className="num">Scored</th>
            <th className="num">Best XI</th>
            <th className="left">Worst week</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.entryId} className={r.entryId === myTeam ? "mine" : undefined}>
              <td className="left">
                <RowNo>{i + 1}</RowNo>
                <Manager id={r.entryId} data={data} />
              </td>
              <td className="num strong">{pct(r.efficiency)}</td>
              <td className={`num ${r.missed > 0 ? "pts-neg" : ""}`}>{r.missed}</td>
              <td className="num">
                {r.perfect}/{r.weeks}
              </td>
              <td className="num">{r.scored}</td>
              <td className="num">{r.best}</td>
              <td className="left">{r.worst && r.worst.missed > 0 ? `GW${r.worst.event}, ${pts(r.worst.missed)}` : "None"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}

function WeekList({ weeks, data, myTeam, showWeek }: { weeks: LineupWeek[]; data: LeagueData; myTeam: number | null; showWeek: boolean }) {
  if (weeks.length === 0) return null;
  return (
    <ul className="plain blunders">
      {weeks.map((w) => (
        <li key={`${w.event}-${w.entryId}`} className={`card${w.entryId === myTeam ? " mine-card" : ""}`}>
          <div className="blunder-head">
            <span>
              {showWeek && <span className="player-meta">GW{w.event} · </span>}
              <Manager id={w.entryId} data={data} mine={myTeam} />
            </span>
            <span className="pts-neg strong">−{pts(w.missed)}</span>
          </div>
          <p className="blunder-line">
            Scored {w.scored}, best XI {w.best}.{" "}
            {w.shouldHavePlayed.length > 0 && (
              <>
                Benched{" "}
                {w.shouldHavePlayed.map((p, i) => (
                  <span key={p.element}>
                    {i > 0 && ", "}
                    <PlayerName id={p.element} data={data} /> {p.points}
                  </span>
                ))}
                {w.shouldHaveBenched.length > 0 && (
                  <>
                    {" "}
                    for{" "}
                    {w.shouldHaveBenched.map((p, i) => (
                      <span key={p.element}>
                        {i > 0 && ", "}
                        <PlayerName id={p.element} data={data} /> {p.points}
                      </span>
                    ))}
                  </>
                )}
                .
              </>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
