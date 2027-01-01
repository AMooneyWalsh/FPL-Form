import { useMemo } from "react";
import { injuriesNow, missedGames, type InjuriesNowRow, type MissedRow } from "../../shared/injuries";
import { lastFinishedEvent } from "../../shared/results";
import type { TableBlock } from "../../shared/share";
import { Explainer, Manager, PlayerName, RowNo, ScrollTable, SectionHead } from "./bits";
import type { LeagueData } from "./data";
import { usePointsBreakdowns } from "./points";
import { PageShare, ShareButton } from "./ShareButton";
import { sectionCard, who } from "./shareCards";

const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** League > Injuries: who's missing players now, and who's lost most to absences all season. */
export function InjuriesView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const now = useMemo(() => injuriesNow(data.playerList, data.owners, [...data.entries.keys()]), [data]);
  const breakdowns = usePointsBreakdowns(data.seasons.lastEvent);
  const last = lastFinishedEvent(data.league);
  const season = useMemo(
    () => (breakdowns.status === "ready" ? missedGames(data.seasons.gameweeks, breakdowns.value.weeks, data.playerList, last).rows : null),
    [data, breakdowns, last],
  );
  const player = (id: number) => data.players.get(id)?.name ?? "Someone";

  /** Full names every flagged player and his chance of missing, not just the first three. */
  const nowTable = (full = false): TableBlock => ({
    kind: "table",
    title: "Right now",
    columns: ["Manager", "Out", "Doubt", "Pts/wk"],
    rows: now.map((r, i) => ({
      mine: r.entryId === myTeam,
      cells: [
        {
          text: `${i + 1}  ${who(data, r.entryId)}`,
          sub: r.players.length
            ? `     ${(full ? r.players : r.players.slice(0, 3)).map((p) => (full ? `${p.player.name} ${p.missChance >= 1 ? "out" : `${Math.round(p.missChance * 100)}% to miss`}` : p.player.name)).join(", ")}`
            : undefined,
        },
        String(r.out),
        String(r.doubtful),
        { text: one(r.impact), tone: r.impact > 0 ? "bad" : undefined },
      ],
    })),
    note: "Pts/wk: the points a game those players usually score, times the chance they miss the next one.",
  });
  /** Full names everyone who missed games, not just the two who missed most. */
  const seasonTable = (rows: MissedRow[], full = false): TableBlock => ({
    kind: "table",
    title: "Season so far",
    columns: ["Manager", "Missed", "Pts lost"],
    rows: rows.map((r, i) => ({
      mine: r.entryId === myTeam,
      cells: [
        {
          text: `${i + 1}  ${who(data, r.entryId)}`,
          sub: r.players.length ? `     ${(full ? r.players : r.players.slice(0, 2)).map((p) => `${player(p.element)} ${p.games}`).join(", ")}` : undefined,
        },
        String(r.missed),
        { text: String(Math.round(r.pointsLost)), tone: r.pointsLost > 0 ? "bad" : undefined },
      ],
    })),
    note: "Games missed by regulars in their squad, and what those players usually score.",
  });

  return (
    <>
      <PageShare
        what="the injury impact"
        card={() =>
          sectionCard(data, {
            title: "Injury impact",
            subtitle: last > 0 ? `Now, and the season to GW${last}` : "Right now",
            blocks: [nowTable(), ...(season ? [seasonTable(season)] : [])],
            caption: now[0] && now[0].impact > 0 ? `Injury impact: ${who(data, now[0].entryId)} hit hardest right now.` : "Injury impact.",
            file: "injuries-all",
          })
        }
        full={() =>
          sectionCard(data, {
            title: "Injury impact",
            subtitle: last > 0 ? `Now, and the season to GW${last}` : "Right now",
            wide: true,
            blocks: [{ kind: "columns", columns: [[nowTable(true)], season ? [seasonTable(season, true)] : []] }],
            caption: now[0] && now[0].impact > 0 ? `Injury impact: ${who(data, now[0].entryId)} hit hardest right now.` : "Injury impact.",
            file: "injuries-all-full",
          })
        }
      />
      <section>
        <SectionHead title="Injuries right now">
          <ShareButton
            what="who's hit hardest by injuries"
            card={() =>
              sectionCard(data, {
                title: "Injuries right now",
                subtitle: "Who's missing the most",
                blocks: [{ ...nowTable(), title: undefined }],
                caption: now[0] && now[0].impact > 0 ? `Injuries right now: ${who(data, now[0].entryId)} hit hardest.` : "Injuries right now.",
                file: "injuries-now",
              })
            }
            full={() =>
              sectionCard(data, {
                title: "Injuries right now",
                subtitle: "Every flagged player in every squad",
                wide: true,
                blocks: [{ ...nowTable(true), title: undefined }],
                caption: now[0] && now[0].impact > 0 ? `Injuries right now: ${who(data, now[0].entryId)} hit hardest.` : "Injuries right now.",
                file: "injuries-now-full",
              })
            }
          />
        </SectionHead>
        <p className="hint">Flagged players in each squad, worst hit first.</p>
        <Explainer>
          <p>
            Uses FPL's own flags: out, suspended, or a chance of playing. Each player counts his points per game times the
            chance he misses the next match, so a 75% player counts a quarter and a star counts more than a squad filler.
            Pts/wk adds those up: roughly the points a week the squad is missing.
          </p>
        </Explainer>
        <NowTable rows={now} data={data} myTeam={myTeam} />
      </section>
      <section>
        <SectionHead title="Season so far">
          {season && (
            <ShareButton
              what="points lost to absences this season"
              card={() =>
                sectionCard(data, {
                  title: "Points lost to absences",
                  subtitle: `This season, to GW${last}`,
                  blocks: [{ ...seasonTable(season), title: undefined }],
                  caption: season[0] ? `Points lost to absences: ${who(data, season[0].entryId)} worst hit, about ${Math.round(season[0].pointsLost)} points.` : "Points lost to absences.",
                  file: `absences-gw${last}`,
                })
              }
              full={() =>
                sectionCard(data, {
                  title: "Points lost to absences",
                  subtitle: `Everyone who missed games, this season, to GW${last}`,
                  wide: true,
                  blocks: [{ ...seasonTable(season, true), title: undefined }],
                  caption: season[0] ? `Points lost to absences: ${who(data, season[0].entryId)} worst hit, about ${Math.round(season[0].pointsLost)} points.` : "Points lost to absences.",
                  file: `absences-gw${last}-full`,
                })
              }
            />
          )}
        </SectionHead>
        <p className="hint">Games regulars in each squad missed, and the points they'd usually have scored.</p>
        <Explainer>
          <p>
            FPL doesn't keep old injury news, so this counts any game a regular missed: a player who'd played in at least
            2 of his club's last 3 matches and got no minutes while his club played. That covers injuries, bans and being
            dropped. Points lost are his average over his last 3 appearances. Bench players count too, since they're part
            of the squad you'd lean on.
          </p>
        </Explainer>
        {breakdowns.status === "error" && <p className="notice error">Couldn't load the gameweeks. Try again in a minute.</p>}
        {breakdowns.status === "loading" && <p className="hint">Loading every gameweek…</p>}
        {season && <SeasonTable rows={season} data={data} myTeam={myTeam} />}
      </section>
    </>
  );
}

function NowTable({ rows, data, myTeam }: { rows: InjuriesNowRow[]; data: LeagueData; myTeam: number | null }) {
  return (
    <ScrollTable>
      <table className="data">
        <thead>
          <tr>
            <th className="left">Manager</th>
            <th className="num" title="Points a week likely to be missing">
              Pts/wk
            </th>
            <th className="num">Out</th>
            <th className="num">Doubt</th>
            <th className="left">Players</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.entryId} className={r.entryId === myTeam ? "mine" : undefined}>
              <td className="left">
                <RowNo>{i + 1}</RowNo>
                <Manager id={r.entryId} data={data} />
              </td>
              <td className={`num strong ${r.impact > 0 ? "pts-neg" : ""}`}>{one(r.impact)}</td>
              <td className="num">{r.out}</td>
              <td className="num">{r.doubtful}</td>
              <td className="left injury-list">
                {r.players.length === 0
                  ? "All fit"
                  : r.players.map((p, j) => (
                      <span key={p.player.id}>
                        {j > 0 && " "}
                        <PlayerName id={p.player.id} data={data} />
                      </span>
                    ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}

function SeasonTable({ rows, data, myTeam }: { rows: MissedRow[]; data: LeagueData; myTeam: number | null }) {
  return (
    <ScrollTable>
      <table className="data">
        <thead>
          <tr>
            <th className="left">Manager</th>
            <th className="num" title="Estimated points those games would have brought">
              Pts lost
            </th>
            <th className="num" title="Games regulars in their squad missed">
              Missed
            </th>
            <th className="left">Most missed</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.entryId} className={r.entryId === myTeam ? "mine" : undefined}>
              <td className="left">
                <RowNo>{i + 1}</RowNo>
                <Manager id={r.entryId} data={data} />
              </td>
              <td className={`num strong ${r.pointsLost > 0 ? "pts-neg" : ""}`}>{Math.round(r.pointsLost)}</td>
              <td className="num">{r.missed}</td>
              <td className="left injury-list">
                {r.players.slice(0, 3).map((p, j) => (
                  <span key={p.element}>
                    {j > 0 && ", "}
                    <PlayerName id={p.element} data={data} detail={false} /> {p.games}
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
