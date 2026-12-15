// A player's own numbers for his page: a lite version of tapping a player in
// the FPL app (season numbers, next fixtures, every match), plus the thing the
// app can't show: who in our league had him each week.

import { useMemo } from "react";
import type { Player, PlayerMatch } from "../../shared/types";
import { clubDifficulty, fixtureRun, isOut } from "../../shared/waivers";
import { pts } from "../../shared/words";
import { FixtureChips, Manager, ScrollTable, SectionHead, StatTile, Tag } from "./bits";
import type { LeagueData } from "./data";

const POSITION: Record<Player["position"], string> = { GKP: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" };

/** Name, club, owner, fitness, season numbers and the next five fixtures. */
export function PlayerOverview({
  p,
  data,
  matches,
  myTeam,
}: {
  p: Player;
  data: LeagueData;
  matches: PlayerMatch[] | null;
  myTeam: number | null;
}) {
  const owner = data.owners.get(p.id) ?? null;
  const clubs = useMemo(() => new Map(data.playerList.map((x) => [x.teamId, x.team])), [data]);
  const difficulty = useMemo(() => clubDifficulty(data.playerList), [data]);
  // Gone from the club (loaned out, sold): his old club's fixtures mean nothing.
  const gone = p.status === "u" || p.status === "n";
  const run = gone ? [] : fixtureRun(p.teamId, data.fixtures, difficulty, 5);
  const sum = (f: (m: PlayerMatch) => number) => (matches ?? []).reduce((t, m) => t + f(m), 0);
  const starts = matches ? sum((m) => (m.minutes > 0 ? 1 : 0)) : null;

  return (
    <article className={`card player-card${owner !== null && owner === myTeam ? " mine-card" : ""}`}>
      <header className="card-head">
        <h2 className="player-title">{p.fullName || p.name}</h2>
        <span className="verdict">{owner !== null ? <Manager id={owner} data={data} mine={myTeam} /> : "Free agent"}</span>
      </header>
      <p className="hint">
        {p.team} · {POSITION[p.position]}
        {p.penaltiesOrder === 1 ? " · On penalties" : ""}
      </p>
      {p.news && <p className={`notice ${isOut(p) ? "error" : "warn"} player-news`}>{p.news}</p>}

      <div className="stat-row">
        <StatTile label="Points" value={String(p.totalPoints)} />
        <StatTile label="Form" value={p.form.toFixed(1)} />
        <StatTile label="Per game" value={p.pointsPerGame.toFixed(1)} />
        <StatTile
          label="Minutes"
          value={String(p.minutes)}
          rank={{ text: `${p.starts} ${p.starts === 1 ? "start" : "starts"}`, tone: "meh" }}
        />
      </div>
      {matches && (
        <div className="stat-row">
          {p.position === "GKP" ? (
            <>
              <StatTile label="Clean sheets" value={String(sum((m) => m.cleanSheets))} />
              <StatTile label="Saves" value={String(sum((m) => m.saves))} />
              <StatTile label="Conceded" value={String(sum((m) => m.goalsConceded))} />
            </>
          ) : (
            <>
              <StatTile label="Goals" value={String(sum((m) => m.goals))} rank={{ text: `xG ${p.xg.toFixed(1)}`, tone: "meh" }} />
              <StatTile label="Assists" value={String(sum((m) => m.assists))} rank={{ text: `xA ${p.xa.toFixed(1)}`, tone: "meh" }} />
              {p.position !== "FWD" && <StatTile label="Clean sheets" value={String(sum((m) => m.cleanSheets))} />}
            </>
          )}
          <StatTile label="Bonus" value={String(sum((m) => m.bonus))} />
        </div>
      )}
      {starts === 0 && <p className="hint">Hasn't played yet this season.</p>}

      {run.length > 0 && (
        <>
          <h3>Next fixtures</h3>
          <FixtureChips run={run} clubs={clubs} />
        </>
      )}
    </article>
  );
}

/** Every match this season, newest first, with who in the league had him that week. */
export function GameByGame({
  p,
  data,
  matches,
  myTeam,
}: {
  p: Player;
  data: LeagueData;
  matches: PlayerMatch[] | null;
  myTeam: number | null;
}) {
  const rows = useMemo(
    () => (matches ?? []).map((m) => ({ m, owner: data.seasons.ownerAt(p.id, m.event) ?? null })).reverse(),
    [matches, data, p.id],
  );
  const split = useMemo(() => {
    const t = { started: 0, benched: 0, unowned: 0 };
    for (const { m, owner } of rows) {
      if (!owner) t.unowned += m.points;
      else if (owner.played) t.started += m.points;
      else t.benched += m.points;
    }
    return t;
  }, [rows]);

  if (!matches || matches.length === 0) return null;
  const keeper = p.position === "GKP";
  return (
    <section>
      <SectionHead title="Game by game" />
      <p className="hint">
        In our league: {pts(split.started)} in someone's team, {pts(split.benched)} on a bench, {pts(split.unowned)} while
        nobody had him.
      </p>
      <ScrollTable>
        <table className="data player-games">
          <thead>
            <tr>
              <th>GW</th>
              <th className="num">Pts</th>
              <th>Had him</th>
              <th>Match</th>
              <th className="num" title="Minutes">Mins</th>
              <th className="num" title="Goals">G</th>
              <th className="num" title="Assists">A</th>
              <th className="num" title="Clean sheet">CS</th>
              <th className="num" title="Goals conceded">GC</th>
              {keeper && (
                <th className="num" title="Saves">
                  Sav
                </th>
              )}
              <th className="num" title="Bonus points">B</th>
              <th className="num" title="Bonus points system score">BPS</th>
              <th className="num" title="Defensive contributions">DC</th>
              <th className="num" title="Yellow and red cards">Cards</th>
              <th className="num" title="Expected goals">xG</th>
              <th className="num" title="Expected assists">xA</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ m, owner }, i) => (
              <tr key={i} className={owner && owner.entryId === myTeam ? "mine" : undefined}>
                <td>{m.event}</td>
                <td className="num">
                  <strong>{m.points}</strong>
                </td>
                <td>
                  {owner ? (
                    <>
                      <Manager id={owner.entryId} data={data} mine={myTeam} />
                      {!owner.played && (
                        <>
                          {" "}
                          <Tag tone="warn">Bench</Tag>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="muted">Nobody</span>
                  )}
                </td>
                <td>{m.minutes > 0 || m.detail ? m.detail : ""}</td>
                <td className="num">{m.minutes}</td>
                <td className="num">{m.goals}</td>
                <td className="num">{m.assists}</td>
                <td className="num">{m.cleanSheets}</td>
                <td className="num">{m.goalsConceded}</td>
                {keeper && <td className="num">{m.saves}</td>}
                <td className="num">{m.bonus}</td>
                <td className="num">{m.bps}</td>
                <td className="num">{m.defcon}</td>
                <td className="num">{cards(m)}</td>
                <td className="num">{m.xg.toFixed(2)}</td>
                <td className="num">{m.xa.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
    </section>
  );
}

function cards(m: PlayerMatch): string {
  if (m.red) return m.yellow ? "Y R" : "R";
  return m.yellow ? "Y" : "";
}
