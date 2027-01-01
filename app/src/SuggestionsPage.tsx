import { useMemo, useState } from "react";
import type { Player } from "../../shared/types";
import { nextEventToPlay } from "../../shared/odds";
import { clubDifficulty, isOut, playerRating, waiverSuggestions, weakestAt, type Suggestion } from "../../shared/waivers";
import { Explainer, FixtureChips, PlayerName } from "./bits";
import type { LeagueData } from "./data";
import { pts } from "../../shared/words";

const POSITIONS = ["All", "GKP", "DEF", "MID", "FWD"] as const;
type Filter = (typeof POSITIONS)[number];
const SHOWN = 15;

export function SuggestionsPage({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const [pos, setPos] = useState<Filter>("All");
  const all = useMemo(() => waiverSuggestions(data.playerList, data.owners, data.fixtures), [data]);
  const clubs = useMemo(() => new Map(data.playerList.map((p) => [p.teamId, p.team])), [data]);
  const mySquad = useMemo(
    () => (myTeam === null ? [] : data.playerList.filter((p) => data.owners.get(p.id) === myTeam)),
    [data, myTeam],
  );
  const shown = all.filter((s) => pos === "All" || s.player.position === pos).slice(0, SHOWN);
  // Who to drop is decided on the same rating as who to sign.
  const rating = useMemo(() => {
    const difficulty = clubDifficulty(data.playerList);
    return (p: Player) => playerRating(p, data.fixtures, difficulty);
  }, [data]);
  const worries = mySquad.filter((p) => p.status !== "a");

  if (data.league.matches.length > 0 && nextEventToPlay(data.league) === null) {
    return <p className="notice">The season's over, so there's nobody left to sign. Suggestions are back in August.</p>;
  }
  return (
    <>
      {myTeam !== null && worries.length > 0 && (
        <section>
          <h2>Your injury worries</h2>
          <ul className="plain facts">
            {worries.map((p) => (
              <li key={p.id}>
                <PlayerName id={p.id} data={data} />
                {p.news && <div className="player-meta">{p.news}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Waiver suggestions</h2>
        <p className="hint">
          The best free agents right now{myTeam !== null && ", and who in your squad to drop for each"}.
        </p>
        <Explainer>
          <p>
            The rating mixes recent form (60%) with points a game this season (40%), then goes up for easy fixtures and
            down for hard ones. Anyone injured or suspended is left out, and doubts are marked down by their chance of
            playing.
          </p>
          <p>Fixture colours are FPL's own difficulty ratings: green is easy, red is hard.</p>
        </Explainer>
        <div className="chips small" role="group" aria-label="Position">
          {POSITIONS.map((p) => (
            <button key={p} className={pos === p ? "chip-btn active" : "chip-btn"} onClick={() => setPos(p)}>
              {p === "All" ? "All" : p}
            </button>
          ))}
        </div>
        {shown.length === 0 && <p className="notice">No free agents to suggest in that position.</p>}
        {shown.map((s, i) => (
          <article key={s.player.id} className="card sugg">
            <div className="sugg-head">
              <span>
                <span className="player-meta">{i + 1}.</span> <PlayerName id={s.player.id} data={data} />
              </span>
              <span className="sugg-rating" title="Rating">
                {s.rating.toFixed(1)}
              </span>
            </div>
            <div className="sugg-stats">{stats(s.player)}</div>
            <FixtureChips run={s.fixtures} clubs={clubs} />
            {myTeam !== null && <Drop squad={mySquad} s={s} rating={rating} data={data} />}
          </article>
        ))}
      </section>

      {!data.officialDifficulty && (
        <p className="notice warn">
          FPL's difficulty ratings couldn't be loaded just now, so fixture colours are an estimate from each club's FPL
          points this season.
        </p>
      )}
    </>
  );
}

function stats(p: Player): string {
  const parts = [
    `Form ${p.form.toFixed(1)}`,
    pts(p.totalPoints),
    `${p.pointsPerGame.toFixed(1)} a game`,
    `${p.starts} starts`,
  ];
  if (p.position !== "GKP") parts.push(`xGI ${(p.xg + p.xa).toFixed(1)}`);
  if (p.penaltiesOrder === 1) parts.push("on penalties");
  return parts.join(" · ");
}

/** Your lowest-rated player in that position, if the free agent is rated higher. */
function Drop({ squad, s, rating, data }: { squad: Player[]; s: Suggestion; rating: (p: Player) => number; data: LeagueData }) {
  const drop = weakestAt(squad, s.player.position, rating);
  if (!drop) return null;
  if (s.rating <= rating(drop)) return <div className="sugg-drop muted">No better than the {s.player.position}s you have.</div>;
  return (
    <div className="sugg-drop">
      Drop <PlayerName id={drop.id} data={data} detail={false} />{" "}
      <span className="player-meta">{isOut(drop) ? "(out)" : `(rated ${rating(drop).toFixed(1)})`}</span>
    </div>
  );
}
