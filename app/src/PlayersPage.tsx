import { useMemo, useState } from "react";
import { passedThrough, playerJourney, waiverBattles, type Stint, type StintEnd } from "../../shared/moves";
import { foldText, Manager, matchesSearch, PlayerName, playerSearchText, SectionHead } from "./bits";
import type { LeagueData } from "./data";
import { useApi } from "./api";
import { GameByGame, PlayerOverview } from "./PlayerStats";
import type { Envelope, PlayerSummary } from "../../shared/types";
import { pts } from "../../shared/words";

const HOW: Record<Stint["how"], string> = {
  draft: "Drafted",
  waiver: "Waiver",
  "free agent": "Free agent",
  trade: "Trade",
  unknown: "Signed",
};

export function PlayersPage({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const [query, setQuery] = useState("");
  const moves = useMemo(() => ({ transactions: data.transactions, trades: data.trades, draft: data.draft }), [data]);

  // Every player who has belonged to anyone this season, with their journeys.
  const everOwned = useMemo(() => {
    const ids = new Set<number>();
    for (const gw of data.seasons.gameweeks) {
      for (const s of Object.values(gw.squads)) [...s.played, ...s.bench].forEach((id) => ids.add(id));
    }
    return [...ids].map((id) => ({ id, stints: playerJourney(id, data.seasons, moves) }));
  }, [data, moves]);

  const q = foldText(query.trim());
  const results = q
    ? everOwned.filter(({ id }) => {
        const p = data.players.get(id);
        return p && matchesSearch(playerSearchText(p), q);
      })
    : [];
  const travelled = [...everOwned]
    .filter((p) => new Set(p.stints.map((s) => s.entryId)).size > 1)
    .sort((a, b) => b.stints.length - a.stints.length || total(b.stints) - total(a.stints))
    .slice(0, 10);

  return (
    <>
      <section>
        <h2>Player journeys</h2>
        <p className="hint">Every manager a player has belonged to this season, and what he scored for each.</p>
        <input
          className="search"
          type="search"
          placeholder="Search a player, e.g. Saka"
          aria-label="Search a player"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {q && results.length === 0 && <p className="notice">Nobody in the league has owned a player matching that.</p>}
        {q && (
          <ul className="plain results">
            {results.slice(0, 20).map(({ id, stints }) => (
              <li key={id}>
                <PlayerName id={id} data={data} /> · {stints.length} {stints.length === 1 ? "owner" : "spells"}
              </li>
            ))}
          </ul>
        )}
      </section>

      {!q && (
        <section>
          <h2>Most travelled</h2>
          {travelled.length === 0 && <p className="notice">Nobody has changed hands yet.</p>}
          {travelled.map(({ id, stints }) => (
            <Journey key={id} id={id} stints={stints} data={data} myTeam={myTeam} titled />
          ))}
        </section>
      )}
    </>
  );
}

/** One player's page (#/player/123): every manager he's belonged to. */
export function PlayerPage({ id, data, myTeam }: { id: number; data: LeagueData; myTeam: number | null }) {
  const stints = useMemo(
    () => playerJourney(id, data.seasons, { transactions: data.transactions, trades: data.trades, draft: data.draft }),
    [id, data],
  );
  const summary = useApi<Envelope<PlayerSummary>>(data.players.has(id) ? `/api/player/${id}` : null, 600);
  const p = data.players.get(id);
  if (!p) return <p className="notice">Couldn't find that player.</p>;
  const matches = summary.status === "ready" ? summary.value.data.matches : null;
  return (
    <section>
      <PlayerOverview p={p} data={data} matches={matches} myTeam={myTeam} />
      <SectionHead title="In our league" />
      {stints.length > 0 ? (
        <Journey id={id} stints={stints} data={data} myTeam={myTeam} />
      ) : (
        <p className="notice">Nobody in the league has owned him this season.</p>
      )}
      {summary.status === "loading" && <p className="hint">Loading his matches…</p>}
      {summary.status === "error" && <p className="notice warn">Couldn't get his matches from FPL just now. It'll try again shortly.</p>}
      <GameByGame p={p} data={data} matches={matches} myTeam={myTeam} />
      <a className="link" href="#/moves/players">
        Search another player
      </a>
    </section>
  );
}

/** One player's owners this season. `titled` adds his name and current owner, for lists of several players. */
function Journey({
  id,
  stints,
  data,
  myTeam,
  titled = false,
}: {
  id: number;
  stints: Stint[];
  data: LeagueData;
  myTeam: number | null;
  titled?: boolean;
}) {
  const hops = passedThrough(id, data.trades, data.seasons);
  const battles = useMemo(() => waiverBattles(data.transactions, data.seasons), [data]);
  /** Where the move that brought him to this manager can be seen in full, if anywhere. */
  const moveLink = (s: Stint): string | null => {
    if (s.tradeId !== undefined) return tradeLink(s.tradeId);
    if (s.how === "waiver" && s.signedIn !== undefined && battles.some((b) => b.event === s.signedIn && b.element === id))
      return battleLink(s.signedIn, id);
    return null;
  };
  return (
    <article className="card">
      {titled && (
        <header className="card-head">
          <PlayerName id={id} data={data} />
          <span className="verdict">{nowOwner(id, data)}</span>
        </header>
      )}
      <ol className="journey">
        {stints.map((s, i) => (
          <li key={i} className={s.entryId === myTeam ? "is-mine" : undefined}>
            <span className="journey-who">
              <Manager id={s.entryId} data={data} />
            </span>
            <span className="journey-when">
              {moveLink(s) ? (
                <a className="link" href={moveLink(s)!}>
                  {HOW[s.how]}
                </a>
              ) : (
                HOW[s.how]
              )}
              {s.draftPick ? ` #${s.draftPick}` : ""} · GW{s.from}
              {s.to !== s.from ? `–${s.to}` : ""}
            </span>
            <span className="journey-pts">{pts(s.points)}</span>
            {s.ended && (
              <span className="journey-end">
                {s.ended.how === "traded" ? (
                  <a className="link" href={tradeLink(s.ended.tradeId)}>
                    {endedText(s.ended, data)}
                  </a>
                ) : (
                  endedText(s.ended, data)
                )}
              </span>
            )}
          </li>
        ))}
      </ol>
      {hops.length > 0 && (
        <p className="hint hops">
          Also passed through, traded on before playing:{" "}
          {hops.map((h) => `${data.labels.get(h.entryId)} (GW${h.event})`).join(", ")}
        </p>
      )}
    </article>
  );
}

/** Who has him today (after this week's waivers and trades), not just at the last gameweek played. */
function nowOwner(id: number, data: LeagueData): string {
  const owner = data.owners.get(id);
  return owner ? `Now: ${data.labels.get(owner)}` : "Unowned now";
}

/** Opens that trade's card on the Trades page. */
export function tradeLink(tradeId: number): string {
  return `#/moves/trades?trade=${tradeId}`;
}

/** Opens that waiver battle on the Waivers page. */
export function battleLink(event: number, element: number): string {
  return `#/moves/waivers?battle=${event}-${element}`;
}

/** "Dropped in GW5 for Robertson (waiver)" or "Traded to Ross in GW5". */
function endedText(e: StintEnd, data: LeagueData): string {
  if (e.how === "traded") return `Traded to ${data.labels.get(e.to) ?? "someone"} in GW${e.event}`;
  return `Dropped in GW${e.event} for ${data.players.get(e.for)?.name ?? "another player"} (${e.kind})`;
}

function total(stints: Stint[]) {
  return stints.reduce((s, x) => s + x.points, 0);
}
