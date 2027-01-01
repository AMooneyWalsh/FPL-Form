import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  bonusTable,
  defconTable,
  fixtureImpacts,
  gamesOf,
  leagueOwners,
  liveMatches,
  liveTable,
  topPerformers,
  type BonusRow,
  type DefconRow,
  type Impact,
  type LiveFixture,
  type LiveGameweek,
  type LiveMatch,
  type LivePlayer,
  type LiveSquad,
  type Owner,
  type Performer,
  type PlayerInfo,
  type SheetLookup,
  type SheetSpot,
  weekStanding,
} from "../../shared/live";
import { expectedTotal, matchCard, matchSummary, PITCH_LABELS, pitchKey, pitchState, stillGoing, type PitchState, predictionCard, roundCard, shirtOf, type ScoresBlock, type MatchView, type ShareBlock } from "../../shared/share";
import { computeStandings, type StandingRow } from "../../shared/standings";
import type { Envelope, Forecast, GameweekOutlook, PredictionSnapshot, Player, TeamSheets } from "../../shared/types";
import { useApi } from "./api";
import { afterFacts, beforeFacts, chanceBefore, duringFacts, UPSET, type Fact, type StoryNames } from "../../shared/matchstory";
import { ordinal } from "../../shared/recap";
import { POSITIONS, type Position } from "../../shared/scoring";
import { Explainer, hashParams, InjuryFlag, Manager, NEW_PLAYER, PlayerName, SectionHead, StatTile, SubNav, Tag, Updated, type TagTone } from "./bits";
import type { LeagueData } from "./data";
import { ShareButton, shareNames, shirtUrl } from "./ShareButton";
import { timeAgo } from "./format";
import { linesRows, sectionCard, signed } from "./shareCards";
import { PredictedTeams, pitchIsOpen, StateKey, type PredictedSide, type TeamPlayer } from "./PredictedTeams";
import { rivalryLink } from "./RivalryView";
import { StandingsTable } from "./StandingsTable";
import { pts } from "../../shared/words";
import { atDeadline, expectedPerGame, liveExpected, explainPoints, predictMatch, projectedSquad, type PredictedPlayer, type Prediction } from "../../shared/predict";
import { scores } from "../../shared/results";
import { asPercents, winChance, type ExpectedPerGame, type WinChance } from "../../shared/winchance";

export const LIVE_VIEWS = [
  { id: "matches", label: "Matches", hint: "This week's head to heads, as they happen" },
  { id: "table", label: "Table", hint: "The league table as it stands right now" },
  { id: "bonus", label: "Bonus", hint: "Bonus points and defensive contributions, match by match" },
  { id: "fixtures", label: "Fixtures", hint: "This week's Premier League matches and who has players in them" },
] as const;
export type LiveView = (typeof LIVE_VIEWS)[number]["id"];

type Phase = "upcoming" | "live" | "done";

interface Club {
  short: string;
  code: number;
}

/** Everything the three views share, worked out once. */
interface Ctx {
  data: LeagueData;
  gw: LiveGameweek;
  myTeam: number | null;
  phase: Phase;
  clubs: Map<number, Club>;
  matches: LiveMatch[];
  owners: Map<number, Owner>;
  table: StandingRow[];
  /** The table as it was before this gameweek, for matches still going on. */
  tableBefore: StandingRow[];
  /** Official team sheets, once out (about an hour before each kick-off). */
  sheets: TeamSheets | null;
  /** FPL's own expected points for this gameweek and the next, if its main site answered. */
  forecast: Forecast | null;
  /** Recent minutes and match difficulty, for the same. */
  outlook: GameweekOutlook | null;
  forecastLoading: boolean;
  /** For a gameweek past its deadline: what its prediction was made from, if it was saved. */
  then: Then | null;
  /** The scores have stopped updating, so nothing should call them live. */
  old: boolean;
}

/** Everything a prediction needs, as it stood at the deadline. */
interface Then {
  data: LeagueData;
  forecast: Forecast;
  outlook: GameweekOutlook;
  rebuilt: boolean;
}

/** Where someone was on this page when they opened a player's, so Back brings them to the same spot. */
interface Place {
  gw: number | null;
  y: number;
  cards: Record<string, boolean>;
  /** The card they were in, and how far down the screen its top was. */
  card?: string;
  top?: number;
}
const savedPlace = (): Place | undefined => (window.history.state as { live?: Place } | null)?.live;

/** The gameweek in the link, if there is one. */
const weekFromLink = (): number | null => {
  const n = Number(hashParams().get("gw"));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Each card's own state if we're coming back to it, otherwise how it normally starts. */
function useOpen(key: string, usual: boolean) {
  return useState(() => savedPlace()?.cards[key] ?? usual);
}

function rememberPlace(e: MouseEvent, gw: number | null) {
  if (!(e.target as Element).closest?.('a[href^="#/player/"]')) return;
  const cards = Object.fromEntries([...document.querySelectorAll<HTMLElement>("[data-card]")].map((el) => [el.dataset.card!, el.getAttribute("aria-expanded") === "true"]));
  const head = (e.target as Element).closest("article")?.querySelector<HTMLElement>("[data-card]");
  const place: Place = { gw, y: window.scrollY, cards, card: head?.dataset.card, top: head?.getBoundingClientRect().top };
  window.history.replaceState({ ...window.history.state, live: place }, "");
}

export function LivePage({ data, myTeam, view }: { data: LeagueData; myTeam: number | null; view: LiveView }) {
  const current = data.game.current_event;
  const hasNext = data.league.matches.some((m) => m.event === current + 1);
  const last = hasNext ? current + 1 : current;
  // null = follow FPL's current gameweek, which moves on at each deadline.
  // Kept in the link (#/live/matches?gw=10), so refresh, Back and a sent link all show the same week.
  const [picked, setPicked] = useState<number | null>(() => savedPlace()?.gw ?? weekFromLink());
  useEffect(() => {
    const onChange = () => window.location.hash.startsWith("#/live") && setPicked(weekFromLink());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const pick = (n: number | null) => {
    setPicked(n);
    const page = window.location.hash.startsWith("#/live") ? window.location.hash.split("?")[0] : "#/live";
    window.history.replaceState(window.history.state, "", n === null ? page : `${page}?gw=${n}`);
  };
  useEffect(() => {
    const onClick = (e: MouseEvent) => rememberPlace(e, picked);
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [picked]);
  const event = picked !== null && picked >= 1 && picked <= last ? picked : current;
  const isCurrent = event === current;
  const live = useApi<Envelope<LiveGameweek>>(event >= 1 ? `/api/live/${event}` : null, isCurrent ? 30 : 3600);
  const old = live.status === "ready" && isCurrent && (live.failing || live.value.stale) === true && Date.now() - Date.parse(live.value.fetchedAt) > OLD_SCORES_MS;
  const showNext = isCurrent && data.game.current_event_finished && hasNext;
  // Team sheets only matter for matches still to start: this week's or next.
  const wantSheets = event > current || (isCurrent && !data.game.current_event_finished);
  const sheets = useApi<Envelope<TeamSheets>>(wantSheets ? `/api/teamsheets/${event}` : null, 60);
  const next = useApi<Envelope<LiveGameweek>>(showNext ? `/api/live/${event + 1}` : null, 3600);
  // For the win chance this week, and the predictions for the next one.
  const wantForecast = event > current || (isCurrent && !data.game.current_event_finished) || showNext;
  const forecast = useApi<Envelope<Forecast>>(wantForecast ? "/api/forecast" : null, 3600);
  const outlookEvent = showNext ? event + 1 : event;
  const outlook = useApi<Envelope<GameweekOutlook>>(wantForecast ? `/api/outlook/${outlookEvent}` : null, 3600);
  const outlookReady = outlook.status === "ready" && outlook.value.data.event === outlookEvent;
  // Once the deadline has gone, expected points come from the numbers saved then, as form moves with every match.
  const locked = event >= 1 && event <= current;
  const snap = useApi<Envelope<PredictionSnapshot>>(locked ? `/api/prediction/${event}` : null, 3600);
  const sameOutlook = wantForecast && outlookEvent === event;
  const own = useApi<Envelope<GameweekOutlook>>(locked && !sameOutlook ? `/api/outlook/${event}` : null, 3600);
  const thenOutlook = sameOutlook ? outlook : own;
  const snapData = locked && snap.status === "ready" && snap.value.data.event === event ? snap.value.data : null;
  const thenOutlookData = thenOutlook.status === "ready" && thenOutlook.value.data.event === event ? thenOutlook.value.data : null;
  const then = useMemo((): Then | null => {
    if (!snapData || !thenOutlookData) return null;
    const { players, forecast } = atDeadline(data.players, snapData);
    return { data: { ...data, players }, forecast, outlook: thenOutlookData, rebuilt: snapData.rebuilt };
  }, [data, snapData, thenOutlookData]);

  if (current < 1) {
    return (
      <>
        <p className="notice">The season hasn't started yet. Live scores appear here from gameweek 1.</p>
        <Updated at={data.fetchedAt} />
      </>
    );
  }
  return (
    <>
      <SubNav page="live" views={LIVE_VIEWS} current={view} label="Live sections" query={isCurrent ? "" : `?gw=${event}`} />
      <GameweekPicker event={event} current={current} last={last} onPick={(n) => pick(n === current ? null : n)} />
      {live.status === "loading" && <p className="notice">Loading gameweek {event}…</p>}
      {live.status === "error" && <p className="notice error">Couldn't load the live scores. {live.message}</p>}
      {/* Scores that should be moving but aren't: say how old they are rather than let them pass for live. */}
      {live.status === "ready" && old && (
        <p className="notice warn">These scores are from {timeAgo(live.value.fetchedAt)}. We can't reach FPL right now, but we keep trying.</p>
      )}
      {live.status === "ready" && (
        <LiveView
          gw={live.value.data}
          next={showNext && next.status === "ready" ? next.value.data : null}
          sheets={wantSheets && sheets.status === "ready" ? sheets.value.data : null}
          forecast={forecast.status === "ready" ? forecast.value.data : null}
          outlook={outlookReady ? outlook.value.data : null}
          forecastLoading={(wantForecast && (forecast.status === "loading" || (!outlookReady && outlook.status !== "error"))) || (locked && (snap.status === "loading" || (snap.status === "ready" && thenOutlook.status === "loading")))}
          then={then}
          data={data}
          myTeam={myTeam}
          view={view}
          old={old}
        />
      )}
      <Updated at={live.status === "ready" && isCurrent ? live.value.fetchedAt : data.fetchedAt} />
    </>
  );
}

/** Older than this during a gameweek and the scores aren't live any more. */
const OLD_SCORES_MS = 3 * 60_000;

/** "‹ Gameweek 6 ›": step back through earlier weeks or on to the next one. */
function GameweekPicker({
  event,
  current,
  last,
  onPick,
}: {
  event: number;
  current: number;
  last: number;
  onPick: (n: number) => void;
}) {
  return (
    <div className="gw-picker">
      <button
        type="button"
        className="gw-step"
        onClick={() => onPick(event - 1)}
        disabled={event <= 1}
        aria-label="Previous gameweek"
      >
        ‹
      </button>
      <div className="gw-picker-mid">
        <strong>Gameweek {event}</strong>
        {event !== current && (
          <button type="button" className="link" onClick={() => onPick(current)}>
            Back to gameweek {current}
          </button>
        )}
      </div>
      <button
        type="button"
        className="gw-step"
        onClick={() => onPick(event + 1)}
        disabled={event >= last}
        aria-label="Next gameweek"
      >
        ›
      </button>
    </div>
  );
}

function phaseOf(gw: LiveGameweek): Phase {
  if (gw.fixtures.length === 0 || gw.fixtures.every((f) => !f.started)) return "upcoming";
  if (gw.fixtures.every((f) => f.finishedProvisional)) return "done";
  return "live";
}

function LiveView({
  gw,
  next,
  sheets,
  forecast,
  outlook,
  forecastLoading,
  then,
  data,
  myTeam,
  view,
  old,
}: {
  gw: LiveGameweek;
  next: LiveGameweek | null;
  sheets: TeamSheets | null;
  forecast: Forecast | null;
  outlook: GameweekOutlook | null;
  forecastLoading: boolean;
  then: Then | null;
  data: LeagueData;
  myTeam: number | null;
  view: LiveView;
  /** The scores have stopped updating. */
  old: boolean;
}) {
  const ctx = useMemo((): Ctx => {
    const info = new Map<number, PlayerInfo>(data.playerList.map((p) => [p.id, { position: p.position, teamId: p.teamId }]));
    const clubs = new Map<number, Club>();
    for (const p of data.playerList) clubs.set(p.teamId, { short: p.team, code: p.teamCode });
    const phase = phaseOf(gw);
    const matches = liveMatches(data.league, gw, info, data.rules, sheetLookup(data.playerList, sheets));
    return {
      data,
      gw,
      myTeam,
      phase,
      clubs,
      matches,
      owners: leagueOwners(matches),
      tableBefore: computeStandings(data.league, gw.event - 1),
      table: phase === "upcoming" ? computeStandings(data.league) : liveTable(data.league, gw.event, matches),
      sheets,
      forecast,
      outlook,
      forecastLoading,
      then,
      old,
    };
  }, [data, gw, myTeam, sheets, forecast, outlook, forecastLoading, then, old]);

  // Back from a player's page: the same spot, once everything that changes the page's height has loaded.
  useEffect(() => {
    const place = savedPlace();
    if (!place || forecastLoading) return;
    const head = place.card ? document.querySelector(`[data-card="${place.card}"]`) : null;
    window.scrollTo(0, head ? window.scrollY + head.getBoundingClientRect().top - (place.top ?? 0) : place.y);
    window.history.replaceState({ ...window.history.state, live: undefined }, "");
  }, [forecastLoading]);

  return (
    <>
      {view === "matches" && <MatchesView ctx={ctx} next={next} />}
      {view === "table" && <TableView ctx={ctx} />}
      {view === "bonus" && <BonusView ctx={ctx} />}
      {view === "fixtures" && <FixturesView ctx={ctx} />}
    </>
  );
}

// ---------------------------------------------------------------- matches

function MatchesView({ ctx, next }: { ctx: Ctx; next: LiveGameweek | null }) {
  const { gw, phase, data, myTeam } = ctx;
  const played = gw.fixtures.filter((f) => f.finishedProvisional).length;
  const mine = (m: LiveMatch) => m.homeEntry === myTeam || m.awayEntry === myTeam;
  const ordered = [...ctx.matches].sort((a, b) => Number(mine(b)) - Number(mine(a))).map((m) => mineOnLeft(m, myTeam));
  const hasLineups = Object.keys(gw.picks).length > 0;
  // Only worth saying while one of the matches it's for is still to start.
  const newsDue = gw.fixtures.some((f) => !f.started && [f.teamH, f.teamA].some((t) => ctx.sheets?.announced.includes(ctx.clubs.get(t)?.short ?? "")));

  return (
    <>
      <section>
        <SectionHead title="Matches">
          <span className={`phase phase-${ctx.old && phase === "live" ? "upcoming" : phase}`}>
            {phase === "live" ? (ctx.old ? "Not updating" : "Live") : phase === "done" ? "Finished" : "Not started"}
          </span>
          {(phase === "upcoming" ? !ctx.forecastLoading && gw.fixtures.length > 0 : hasLineups) && (
            <ShareButton what={`all of gameweek ${gw.event}`} label="Share all" card={() => roundShare(ctx, ordered)} />
          )}
        </SectionHead>
        <p className="hint">
          {phase === "live" && `${played} of ${gw.fixtures.length} matches finished${ctx.old ? "" : " · updates every 30 seconds"}.`}
          {phase === "done" &&
            (gw.fixtures.every((f) => f.finished)
              ? "All matches finished and FPL has confirmed the points."
              : "All matches are over. FPL is still confirming bonus and subs, so scores may move a little.")}
          {phase === "upcoming" && firstKickoff(gw) && `First kick-off ${formatKickoff(firstKickoff(gw)!)}.`}
        </p>
        {newsDue && (
          <p className="hint">
            Team news is in for some matches: <Tag tone="good">Starting</Tag> <Tag tone="warn">Bench</Tag>{" "}
            <Tag tone="bad">Not in squad</Tag> until kick-off.
          </p>
        )}
        {!hasLineups && (
          <p className="notice">
            Starting XIs appear once the deadline passes. Until then, tap a match to see the best XI each manager
            could pick from their squad as it stands now.
          </p>
        )}
        {phase === "upcoming" && (
          <Explainer label="How the predictions work">
            <p>
              Each player's expected points come from his points per game and recent form, FPL's own forecast, his
              minutes over the last five gameweeks, how hard his match is, and his fitness. Before the deadline we add up the best XI each manager could pick from their squad now. After it, we
              use the XI they actually picked.
            </p>
            <p>
              We checked it on gameweeks 6 to 18. It picks the right winner about 3 times in 5, and misses a manager's score
              by about 9 points on average. FPL is hard to predict, so treat close ones as a coin toss.
            </p>
          </Explainer>
        )}
        {phase !== "upcoming" && <YourWeek ctx={ctx} />}
        {ordered.map((m) => (
          <MatchCard key={`${m.homeEntry}-${m.awayEntry}`} m={m} ctx={ctx} startOpen={mine(m)} />
        ))}
      </section>

      {phase !== "upcoming" && (
        <a className="card link-card" href={gw.event === data.game.current_event ? "#/live/table" : `#/live/table?gw=${gw.event}`}>
          <strong>{phase === "live" ? "Live table" : `Table after gameweek ${gw.event}`}</strong>
          <span className="muted">
            {phase === "live" ? "Where everyone would be if it ended now" : "With this week's places gained and lost"} →
          </span>
        </a>
      )}

      {phase !== "upcoming" && <Performers ctx={ctx} />}

      {next && (
        <section>
          <h2>Next up: gameweek {next.event}</h2>
          <p className="hint">
            {firstKickoff(next) ? `First kick-off ${formatKickoff(firstKickoff(next)!)}.` : "Fixtures to be confirmed."}{" "}
            Scores are predictions, with the predicted winner in bold.
          </p>
          <div className="card">
            <ul className="plain pairings">
              {data.league.matches
                .filter((m) => m.event === next.event)
                .map((m) => {
                  const toEntry = (id: number) => data.league.league_entries.find((e) => e.id === id)?.entry_id ?? 0;
                  const [a, b] = [toEntry(m.league_entry_1), toEntry(m.league_entry_2)].sort(
                    (x, y) => Number(y === myTeam) - Number(x === myTeam),
                  );
                  const p = predictionFor({ home: null, away: null, homeEntry: a, awayEntry: b }, next, { ...ctx, then: null });
                  return (
                    <li key={`${a}-${b}`} className={a === myTeam || b === myTeam ? "is-mine" : undefined}>
                      <span>
                        <Manager id={a} data={data} />
                      </span>
                      {p ? (
                        <span className="pairing-score">
                          <span className={p.winner === "home" ? "winner" : undefined}>{p.home.toFixed(1)}</span> –{" "}
                          <span className={p.winner === "away" ? "winner" : undefined}>{p.away.toFixed(1)}</span>
                        </span>
                      ) : (
                        <span className="pairing-score">v</span>
                      )}
                      <span>
                        <Manager id={b} data={data} />
                      </span>
                    </li>
                  );
                })}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}

/** The viewer's score this week against the rest of the league: the median and their place. */
function YourWeek({ ctx }: { ctx: Ctx }) {
  if (ctx.myTeam === null) return null;
  const w = weekStanding(ctx.matches, ctx.myTeam);
  if (!w) return null;
  const diff = w.score - w.median;
  const third = w.of / 3;
  const placeTone = w.rank <= third ? "good" : w.rank > w.of - third ? "bad" : "meh";
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return (
    <div className="stat-row your-week" aria-label="Your week so far">
      <StatTile label="Your score" value={String(w.score)} />
      <StatTile
        label="vs median"
        value={diff === 0 ? "Level" : `${diff > 0 ? "+" : ""}${fmt(diff)}`}
        rank={{ text: `Median ${fmt(w.median)}`, tone: diff > 0 ? "good" : diff < 0 ? "bad" : "meh" }}
      />
      <StatTile
        label="This week"
        value={`${w.tied ? "=" : ""}${ordinal(w.rank)}`}
        rank={{ text: `of ${w.of}`, tone: placeTone }}
      />
    </div>
  );
}

/** Neither side has anyone left who could change the score. */
function isDecided(m: LiveMatch, phase: Phase): boolean {
  return !!(m.home && m.away && (phase === "done" || (m.home.settled && m.away.settled)));
}

/** FPL has finished the gameweek: scores are official and won't move again. */
function gwConfirmed(ctx: Ctx): boolean {
  const { current_event, current_event_finished } = ctx.data.game;
  return ctx.gw.event < current_event || (ctx.gw.event === current_event && current_event_finished);
}

/** The viewer's own match, turned round so their team is on the left. */
function mineOnLeft(m: LiveMatch, myTeam: number | null): LiveMatch {
  if (myTeam === null || m.awayEntry !== myTeam) return m;
  return { home: m.away, away: m.home, homeEntry: m.awayEntry, awayEntry: m.homeEntry };
}

function MatchCard({ m, ctx, startOpen }: { m: LiveMatch; ctx: Ctx; startOpen: boolean }) {
  const card = `m${ctx.gw.event}-${Math.min(m.homeEntry, m.awayEntry)}`;
  const [open, setOpen] = useOpen(card, startOpen);
  const { phase, myTeam } = ctx;
  const h = m.home?.score ?? null;
  const a = m.away?.score ?? null;
  const isMine = m.homeEntry === myTeam || m.awayEntry === myTeam;
  const decided = isDecided(m, phase);
  const final = gwConfirmed(ctx);
  const prediction = useMemo(() => (phase === "upcoming" ? predictionFor(m, ctx.gw, ctx) : null), [m, ctx, phase]);
  const expected = useMemo(() => (phase === "upcoming" ? null : expectedTotals(m, ctx)), [m, ctx, phase]);
  const chance = useMemo(
    () => (phase !== "upcoming" && !decided && m.home && m.away ? winChance(m.home, m.away, ctx.gw, expectedFor(ctx)) : null),
    [m, ctx, phase, decided],
  );
  const names = shareNames(ctx.data);
  const record = (entry: number) => {
    const row = standing(ctx, entry, decided);
    return row && row.played > 0 ? `${ordinal(row.rank)} · ${row.won}-${row.drawn}-${row.lost}` : undefined;
  };
  const predicted = (view: MatchView) => predictionCard(m, ctx.gw.event, prediction!, names, { view, record, facts: predictionFacts(m, prediction!, ctx), subtitle: kickoffLine(ctx) });
  const played = (view: MatchView) =>
    matchCard(m, ctx.gw.event, final ? "final" : decided ? "done" : "live", names, {
      view,
      record,
      nextGame: (p) => nextGame(p, ctx),
      xp: expectedAtDeadline(ctx),
      chance,
      facts: m.home && m.away ? playedFacts(m.home, m.away, decided, ctx) : undefined,
    });
  const more = (
    <button type="button" className="lv-more" aria-expanded={open} aria-label={`${phase === "upcoming" ? "Teams" : "Lineups"} for ${ctx.data.labels.get(m.homeEntry)} v ${ctx.data.labels.get(m.awayEntry)}`} onClick={() => setOpen((o) => !o)}>
      {phase === "upcoming" ? "Teams" : "Lineups"}
    </button>
  );
  return (
    <article className={`card match ${isMine ? "mine-card" : ""}`}>
      <button className="lv-head" data-card={card} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <MatchSide entry={m.homeEntry} ctx={ctx} record={record(m.homeEntry)} />
        {phase === "upcoming" ? (
          <span className="lv-score muted">v</span>
        ) : (
          <span className="lv-score lv-nums">
            <span className={h !== null && a !== null && h < a ? "behind" : undefined}>{h ?? "–"}</span>
            <span className="dash">–</span>
            <span className={h !== null && a !== null && a < h ? "behind" : undefined}>{a ?? "–"}</span>
          </span>
        )}
        <MatchSide entry={m.awayEntry} ctx={ctx} record={record(m.awayEntry)} right />
        {phase === "live" && m.home && m.away && (
          <span className="lv-left">
            {[m.home, m.away].map((s) => (
              <span key={s.entryId}>
                <Dots squad={s} />
                <span className="lv-summary">{stillGoing(s)}</span>
              </span>
            ))}
          </span>
        )}
        {phase !== "upcoming" && m.home && m.away && (
          <span className={`lv-story${h === a ? " level" : ""}`}>
            {matchSummary(m, names.managers.get(m.homeEntry) ?? "Someone", names.managers.get(m.awayEntry) ?? "Someone", decided, chance)}
            {decided && !final && <span className="muted"> FPL still to confirm.</span>}
          </span>
        )}
      </button>
      {prediction && (
        <>
          <PredictionPanel p={prediction} m={m} ctx={ctx} />
          <div className="share-row lv-share">
            {more}
            <ShareButton
              what={`the prediction for ${ctx.data.labels.get(m.homeEntry)} v ${ctx.data.labels.get(m.awayEntry)}`}
              card={() => predicted("phone")}
              full={() => predicted("full")}
              pitch={() => predicted("pitch")}
              pitchFirst={() => open && pitchIsOpen(false)}
            />
          </div>
        </>
      )}
      {chance && <ChanceBar chance={chance} homeEntry={m.homeEntry} awayEntry={m.awayEntry} ctx={ctx} />}
      {/* On its own line, and dated, as it can disagree with the chances above: those move with the match, this doesn't. */}
      {expected && (
        <p className="lv-xp">
          Expected at the deadline: {expected.home.toFixed(1)} – {expected.away.toFixed(1)}
        </p>
      )}
      {m.home && m.away && phase !== "upcoming" && (
        <div className="share-row lv-share">
          {more}
          <ShareButton
            what={`${ctx.data.labels.get(m.homeEntry)} v ${ctx.data.labels.get(m.awayEntry)}`}
            card={() => played("phone")}
            full={() => played("full")}
            pitch={() => played("pitch")}
            pitchFirst={() => open && expected !== null && pitchIsOpen(true)}
          />
        </div>
      )}
      {open && prediction && <PredictedMatch m={m} p={prediction} ctx={ctx} />}
      {open && !prediction && m.home && m.away && (expected ? <PlayedMatch home={m.home} away={m.away} ctx={ctx} /> : <Lineups home={m.home} away={m.away} ctx={ctx} />)}
      {open && !prediction && !(m.home && m.away) && (
        // Before the deadline: the squads as they stand now (FPL only reveals who starts at the deadline).
        ctx.gw.event >= ctx.data.game.current_event ? (
          <SquadPreview home={m.homeEntry} away={m.awayEntry} ctx={ctx} />
        ) : (
          <p className="hint lv-pad">Lineups appear once the deadline passes.</p>
        )
      )}
    </article>
  );
}

// What the share pictures say, which depends on the gameweek (shared/matchstory.ts).

const storyNames = ({ data }: Ctx): StoryNames => ({
  manager: (entry) => data.labels.get(entry) ?? "Someone",
  player: (element) => data.players.get(element)?.name ?? "Someone",
});

const kickoffLine = (ctx: Ctx) => {
  const first = firstKickoff(ctx.gw);
  return first ? `First kick-off ${formatKickoff(first)}` : undefined;
};

function predictionFacts(m: LiveMatch, p: Prediction, ctx: Ctx): Fact[] {
  const at = (xi: PredictedPlayer[], pos: Position) => xi.filter((x) => ctx.data.players.get(x.element)?.position === pos).reduce((n, x) => n + x.points, 0);
  const positions = Object.fromEntries(POSITIONS.map((pos) => [pos, [at(p.homeXi, pos), at(p.awayXi, pos)]])) as Record<Position, [number, number]>;
  return beforeFacts({ league: ctx.data.league, event: ctx.gw.event, home: m.homeEntry, away: m.awayEntry, positions }, storyNames(ctx));
}

function playedFacts(home: LiveSquad, away: LiveSquad, decided: boolean, ctx: Ctx): Fact[] {
  if (!decided) return duringFacts(home, away, ctx.gw, expectedFor(ctx), (iso) => formatKickoff(iso, true), storyNames(ctx));
  return afterFacts(
    { league: ctx.data.league, event: ctx.gw.event, home, away, rules: ctx.data.rules, table: ctx.table, xp: expectedAtDeadline(ctx), before: deadlineChance(home, away, ctx) },
    storyNames(ctx),
  );
}

/** Each side's chance at the deadline. Null if the numbers weren't saved. */
function deadlineChance(home: LiveSquad, away: LiveSquad, { then, gw }: Ctx): WinChance | null {
  return then ? chanceBefore(home, away, gw, expectedPerGame(then.data.players, gw, then.forecast, then.outlook)) : null;
}

/** The whole gameweek as one picture: predictions, live scores or results, whichever it is now. */
function roundShare(ctx: Ctx, matches: LiveMatch[]) {
  const n = storyNames(ctx);
  const { phase, gw, myTeam } = ctx;
  const upcoming = phase === "upcoming";
  const facts: Fact[] = [];
  const rows = matches.flatMap((m): (ScoresBlock["rows"][number] & { gap: number; chanceOf: number; who: string })[] => {
    const names: [string, string] = [n.manager(m.homeEntry), n.manager(m.awayEntry)];
    const mine = m.homeEntry === myTeam || m.awayEntry === myTeam;
    if (upcoming) {
      const p = predictionFor(m, gw, ctx);
      if (!p) return [];
      const c = asPercents(p.chance);
      const leader = p.winner === null ? null : p.winner === "home" ? 0 : 1;
      return [{ names, scores: [p.home.toFixed(1), p.away.toFixed(1)], leader, notes: [`${c.home}% to win`, `${c.away}% to win`], chance: c, mine, gap: Math.abs(c.home - c.away), chanceOf: Math.max(c.home, c.away), who: `${names[leader ?? 0]} over ${names[1 - (leader ?? 0)]}` }];
    }
    if (!m.home || !m.away) return [];
    const [h, a] = [m.home.score, m.away.score];
    const decided = isDecided(m, phase);
    const c = decided ? undefined : asPercents(winChance(m.home, m.away, gw, expectedFor(ctx)));
    const left = (s: LiveSquad) => (s.toPlay > 0 ? `${s.toPlay} to play` : "All played");
    return [{ names, scores: [String(h), String(a)], leader: h === a ? null : h > a ? 0 : 1, notes: phase === "live" ? c ? [`${left(m.home)} · ${c.home}%`, `${left(m.away)} · ${c.away}%`] : [left(m.home), left(m.away)] : undefined, chance: c, mine, gap: Math.abs(h - a), chanceOf: 0, who: "" }];
  });
  const byGap = [...rows].sort((x, y) => x.gap - y.gap);
  if (upcoming && byGap.length > 0) {
    const close = byGap[0];
    const sure = [...rows].sort((x, y) => y.chanceOf - x.chanceOf)[0];
    facts.push({ label: "Closest call", text: `${close.names[0]} v ${close.names[1]}` }, { label: "Safest bet", text: `${sure.who}, ${sure.chanceOf}%` });
  } else if (rows.length > 0) {
    const squads = matches.flatMap((m) => [m.home, m.away]).filter((s): s is LiveSquad => s !== null).sort((x, y) => y.score - x.score);
    const star = topPerformers(matches, 1).best[0];
    if (squads[0]?.score > 0) facts.push({ label: "Top score", text: `${n.manager(squads[0].entryId)}, ${pts(squads[0].score)}` });
    if (star?.points > 0) facts.push({ label: "Star", text: `${n.player(star.element)} (${n.manager(star.entryId)}), ${pts(star.points)}` });
    if (phase === "done") {
      const close = byGap[0];
      const big = byGap.at(-1)!;
      const score = (r: typeof close) => (r.gap === 0 ? `${r.names[0]} and ${r.names[1]} drew` : `${r.names[r.leader!]} beat ${r.names[1 - r.leader!]} by ${r.gap}`);
      facts.push({ label: "Closest", text: score(close) }, { label: "Biggest win", text: score(big) });
      const upset = matches
        .flatMap((m) => {
          if (!m.home || !m.away || m.home.score === m.away.score) return [];
          const c = deadlineChance(m.home, m.away, ctx);
          if (!c) return [];
          const homeWon = m.home.score > m.away.score;
          return [{ name: n.manager(homeWon ? m.homeEntry : m.awayEntry), over: n.manager(homeWon ? m.awayEntry : m.homeEntry), chance: Math.round((homeWon ? c.home : c.away) * 100) }];
        })
        .sort((x, y) => x.chance - y.chance)[0];
      if (upset && upset.chance < UPSET * 100) facts.push({ label: "Upset", text: `${upset.name} over ${upset.over}, from ${Math.max(1, upset.chance)}%` });
    }
  }
  return roundCard(gw.event, upcoming ? "before" : phase === "live" ? "during" : "after", gwConfirmed(ctx), rows, facts, ctx.data.league.league.name, upcoming ? kickoffLine(ctx) : undefined);
}

/** A manager's row in the table. A match still going on isn't a win or a loss yet, so it's left out until it's decided. */
function standing(ctx: Ctx, entry: number, decided: boolean): StandingRow | undefined {
  return (ctx.phase === "upcoming" || decided ? ctx.table : ctx.tableBefore).find((r) => r.entryId === entry);
}

/** A player's next match still to start, e.g. "Sat 15:00 v CHE". */
function nextGame(p: LivePlayer, ctx: Ctx): { at: string; text: string } | null {
  const f = gamesOf(p.teamId, ctx.gw)
    .filter((x) => !x.started && x.kickoff)
    .sort((a, b) => a.kickoff!.localeCompare(b.kickoff!))[0];
  if (!f) return null;
  const them = ctx.clubs.get(f.teamH === p.teamId ? f.teamA : f.teamH)?.short ?? "?";
  return { at: f.kickoff!, text: `${formatKickoff(f.kickoff!, true)} v ${them}` };
}

/** What each player should score in a game. Once the deadline has gone that's fixed, bar anyone ruled out since (see liveExpected). */
function expectedFor({ data, gw, forecast, outlook, then }: Ctx): ExpectedPerGame {
  if (!then) return expectedPerGame(data.players, gw, forecast, outlook);
  return liveExpected(expectedPerGame(then.data.players, gw, then.forecast, then.outlook), data.players);
}

/**
 * Who should win a match that hasn't started. Uses the real XIs once the
 * deadline has passed, otherwise each squad's best XI on expected points.
 */
function predictionFor(m: LiveMatch, gw: LiveGameweek, ctx: Ctx): Prediction | null {
  const { forecastLoading } = ctx;
  const { data, forecast, outlook } = ctx.then ?? ctx;
  // Wait for all the numbers, so the score doesn't change a moment after they appear.
  if (forecastLoading || gw.fixtures.length === 0) return null;
  const expected = expectedPerGame(data.players, gw, forecast, outlook);
  if (m.home && m.away) return predictMatch(m.home, m.away, gw, expected);
  const squad = (entry: number) => data.playerList.filter((p) => data.owners.get(p.id) === entry);
  const [home, away] = [squad(m.homeEntry), squad(m.awayEntry)];
  if (home.length === 0 || away.length === 0) return null;
  return predictMatch(projectedSquad(home, gw, data.rules, expected), projectedSquad(away, gw, data.rules, expected), gw, expected);
}

/** Both teams behind a predicted score: the XI we counted, and the rest of each squad. */
function PredictedMatch({ m, p, ctx }: { m: LiveMatch; p: Prediction; ctx: Ctx }) {
  const { gw } = ctx;
  const { data, forecast, outlook } = ctx.then ?? ctx;
  const expected = useMemo(() => expectedPerGame(data.players, gw, forecast, outlook), [data, gw, forecast, outlook]);
  const side = (entry: number, squad: LiveSquad | null, xi: PredictedPlayer[]): PredictedSide => {
    const counted = new Set(xi.map((x) => x.element));
    const everyone = squad
      ? [...squad.players].sort((a, b) => a.slot - b.slot).map((x) => x.element)
      : data.playerList
          .filter((x) => data.owners.get(x.id) === entry)
          .sort((a, b) => POSITION_ORDER[a.position] - POSITION_ORDER[b.position])
          .map((x) => x.id);
    return {
      name: data.labels.get(entry) ?? "Someone",
      xi,
      bench: everyone
        .filter((el) => !counted.has(el))
        .map((element) => ({ element, points: expected(element) * gamesOf(data.players.get(element)?.teamId, gw).length })),
    };
  };
  return (
    <PredictedTeams
      data={data}
      home={side(m.homeEntry, m.home, p.homeXi)}
      away={side(m.awayEntry, m.away, p.awayXi)}
      note={m.home && m.away ? "The teams they picked." : "The best XI each squad could field. Real teams show after the deadline."}
      {...teamPieces(ctx)}
    />
  );
}

/** What PredictedTeams needs from this page to draw and explain a player. */
function teamPieces(ctx: Ctx) {
  const { data, forecast, outlook } = ctx.then ?? ctx;
  return {
    why: (el: number) => {
      const player = data.players.get(el);
      return player ? explainPoints(player, data.players, ctx.gw, forecast, outlook, (id) => ctx.clubs.get(id)?.short ?? "?") : null;
    },
    shirt: (x: Player) => <Shirt teamId={x.teamId} gk={x.position === "GKP"} ctx={ctx} />,
    news: (x: Player) => <SheetTag p={x} ctx={ctx} />,
    kickoff: (iso: string) => formatKickoff(iso, true),
  };
}

/** Each player's expected points at the deadline, over all his matches this gameweek. Null if they weren't saved. */
function expectedAtDeadline({ then, gw }: Ctx): ((p: LivePlayer) => number) | null {
  if (!then) return null;
  const perGame = expectedPerGame(then.data.players, gw, then.forecast, then.outlook);
  return (p) => perGame(p.element) * gamesOf(p.teamId, gw).length;
}

/** What each side was expected to score with the XI they picked. */
function expectedTotals(m: LiveMatch, ctx: Ctx): { home: number; away: number } | null {
  const xp = expectedAtDeadline(ctx);
  if (!xp || !m.home || !m.away) return null;
  return { home: expectedTotal(m.home, xp), away: expectedTotal(m.away, xp) };
}

/** A live player as the views draw him. */
function teamPlayer(p: LivePlayer, xp: (p: LivePlayer) => number): TeamPlayer {
  return { element: p.element, points: xp(p), scored: p.status === "to-play" && p.points === 0 ? null : p.points, state: pitchState(p.status) };
}

/** A match under way or finished: points against what was expected, in the same three views as a prediction. */
function PlayedMatch({ home, away, ctx }: { home: LiveSquad; away: LiveSquad; ctx: Ctx }) {
  const xp = expectedAtDeadline(ctx)!;
  const side = (s: LiveSquad): PredictedSide => {
    const players = [...s.players].sort((a, b) => a.slot - b.slot);
    const show = (p: LivePlayer) => teamPlayer(p, xp);
    return {
      name: ctx.data.labels.get(s.entryId) ?? "Someone",
      xi: players.filter((p) => p.slot <= ctx.data.rules.play).map(show),
      counting: players.filter((p) => p.counts).map(show),
      bench: players.filter((p) => !p.counts).map(show),
    };
  };
  return (
    <PredictedTeams
      data={ctx.then!.data}
      home={side(home)}
      away={side(away)}
      note={`Small number: expected points (xP) at the deadline${ctx.then!.rebuilt ? ", worked out afterwards, so it can miss injury news" : ""}.`}
      lineups={
        <>
          <Lineups home={home} away={away} ctx={ctx} />
        </>
      }
      {...teamPieces(ctx)}
    />
  );
}

/** The predicted score, the winner in words and each side's chance. */
function PredictionPanel({ p, m, ctx }: { p: Prediction; m: LiveMatch; ctx: Ctx }) {
  const name = (id: number) => ctx.data.labels.get(id) ?? "Someone";
  return (
    <div className="lv-predict">
      <p className="lv-predict-label">Predicted score</p>
      <p className="lv-predict-nums">
        <span className={p.winner === "away" ? "muted" : undefined}>{p.home.toFixed(1)}</span>
        <span className="muted">–</span>
        <span className={p.winner === "home" ? "muted" : undefined}>{p.away.toFixed(1)}</span>
      </p>
      <p className="lv-predict-winner">
        {p.winner === null ? (
          "Too close to call"
        ) : (
          <>
            Predicted winner: <strong>{name(p.winner === "home" ? m.homeEntry : m.awayEntry)}</strong>
          </>
        )}
      </p>
      <ChanceBar chance={p.chance} homeEntry={m.homeEntry} awayEntry={m.awayEntry} ctx={ctx} />
      <a className="link lv-predict-link" href={rivalryLink(m.homeEntry, m.awayEntry)}>
        Their head to head ›
      </a>
    </div>
  );
}

/** Each side's chance of winning. */
function ChanceBar({ chance, homeEntry, awayEntry, ctx }: { chance: WinChance; homeEntry: number; awayEntry: number; ctx: Ctx }) {
  const c = asPercents(chance);
  const name = (id: number) => ctx.data.labels.get(id) ?? "Someone";
  return (
    <div className="lv-chance" title="Each side's chance of winning, from the score now and what their players still to play should score (form, minutes, fixture and FPL's own forecast), allowing for teammates in the same match scoring together">
      <div className="lv-chance-bar" aria-hidden="true">
        <span className="home" style={{ flexGrow: c.home }} />
        {c.draw > 0 && <span className="draw" style={{ flexGrow: c.draw }} />}
        <span className="away" style={{ flexGrow: c.away }} />
      </div>
      <p className="lv-chance-words">
        <span>
          {name(homeEntry)} <strong>{c.home}%</strong>
        </span>
        {c.draw > 0 && <span className="muted">Draw {c.draw}%</span>}
        <span>
          <strong>{c.away}%</strong> {name(awayEntry)}
        </span>
      </p>
    </div>
  );
}

/** Average score over the same last five matches as the W/D/L chips. */
function lastFiveAverage(ctx: Ctx, entry: number): number {
  const last = scores(ctx.data.league).filter((s) => s.entryId === entry).slice(-5);
  return Math.round(last.reduce((sum, s) => sum + s.score, 0) / last.length);
}

function MatchSide({ entry, ctx, record, right }: { entry: number; ctx: Ctx; record?: string; right?: boolean }) {
  const row = ctx.phase === "upcoming" ? standing(ctx, entry, false) : undefined;
  return (
    <span className={`lv-side ${right ? "right" : ""}`}>
      <span className="lv-name">{ctx.data.labels.get(entry)}</span>
      <span className="lv-team">{ctx.data.entries.get(entry)?.entry_name}</span>
      {record && <span className="lv-rec">{record}</span>}
      {row && row.played > 0 && (
        <>
          <span className="form" role="img" aria-label={`Last five, oldest first: ${row.results.slice(-5).join(" ")}`}>
            {row.results.slice(-5).map((r, i) => (
              <span key={i} className={`chip ${r}`}>
                {r}
              </span>
            ))}
          </span>
          <span className="lv-rec">{lastFiveAverage(ctx, entry)} avg, last 5</span>
        </>
      )}
    </span>
  );
}

/** One dot for each player who counts, in the same five states as the points boxes. Players on now first, then those still to come. */
function Dots({ squad }: { squad: LiveSquad }) {
  const states = squad.players.filter((p) => p.counts).map((p) => pitchState(p.status));
  const order: PitchState[] = ["playing", "bench", "waiting", "played", "off"];
  return (
    <span className="lv-dots" aria-hidden="true">
      {states
        .sort((a, b) => order.indexOf(a) - order.indexOf(b))
        .map((s, i) => (
          <span key={i} className={`lv-dot ${s}`} />
        ))}
    </span>
  );
}

// ---------------------------------------------------------------- lineups


/** Out there now, or on the bench of a match that's on. */
const onNow = (p: LivePlayer, ctx: Ctx) => p.status === "playing" || (p.status === "on-bench" && nextGame(p, ctx) === null);
const stillToPlay = (p: LivePlayer, ctx: Ctx) => !onNow(p, ctx) && (p.status === "to-play" || p.status === "on-bench");

/**
 * Both line-ups side by side. While matches are on they're grouped by what
 * matters then, like the share pictures: who's on now, who's still to play,
 * who's done. Otherwise they're in the order the manager picked them. Row n
 * holds each side's nth player, so the two columns stay level.
 */
function Lineups({ home, away, ctx }: { home: LiveSquad; away: LiveSquad; ctx: Ctx }) {
  const bySlot = (s: LiveSquad) => [...s.players].sort((a, b) => a.slot - b.slot);
  const sides = [home, away].map((squad) => {
    const counting = bySlot(squad).filter((p) => p.counts);
    return { squad, counting, bench: bySlot(squad).filter((p) => !p.counts) };
  });
  const split = ctx.phase === "live" && sides.some((s) => s.counting.some((p) => onNow(p, ctx) || stillToPlay(p, ctx)));
  const kickoff = (p: LivePlayer) => nextGame(p, ctx)?.at ?? "9";
  const groups: { title: string; empty: string; pick: (s: (typeof sides)[number]) => LivePlayer[]; side?: (s: LiveSquad) => string }[] = [
    ...(split
      ? [
          { title: "On now", empty: "Nobody on now", pick: (s: (typeof sides)[number]) => s.counting.filter((p) => onNow(p, ctx)) },
          {
            title: "Still to play",
            empty: "Nobody left",
            pick: (s: (typeof sides)[number]) => s.counting.filter((p) => stillToPlay(p, ctx)).sort((a, b) => kickoff(a).localeCompare(kickoff(b)) || a.slot - b.slot),
          },
          { title: "Done", empty: "Nobody yet", pick: (s: (typeof sides)[number]) => s.counting.filter((p) => !onNow(p, ctx) && !stillToPlay(p, ctx)) },
        ]
      : [{ title: "Team", empty: "", pick: (s: (typeof sides)[number]) => s.counting }]),
    { title: "Bench", empty: "", pick: (s) => s.bench, side: (s) => pts(s.benchPoints) },
  ];
  const key = pitchKey(sides.flatMap((s) => s.squad.players.map((p) => pitchState(p.status))));
  return (
    <>
      {groups.map(({ title, empty, pick, side }) => {
        const lists = sides.map(pick);
        const most = Math.max(...lists.map((l) => l.length));
        if (most === 0) return null;
        return (
          <section key={title} className={`lv-group${title === "Bench" ? " bench" : title === "On now" ? " on-now" : ""}`} aria-label={title}>
            {lists.map((list, i) => (
              <h4 key={i} className="lv-group-head">
                {title}
                <span>{side ? side(sides[i].squad) : split ? list.length : ""}</span>
              </h4>
            ))}
            {Array.from({ length: most }, (_, n) =>
              lists.map((list, i) =>
                list[n] ? (
                  <PlayerRow key={`${i}-${list[n].element}`} p={list[n]} squad={sides[i].squad} ctx={ctx} />
                ) : (
                  <div key={`${i}-${n}`} className="lv-row empty">
                    {n === 0 && empty}
                  </div>
                ),
              ),
            )}
          </section>
        );
      })}
      <StateKey states={key} />
    </>
  );
}

type SheetStatus = SheetSpot;

/** Team sheet spot by FPL player id, for clubs whose sheet is out. */
function sheetLookup(players: Player[], sheets: TeamSheets | null): SheetLookup | undefined {
  if (!sheets || sheets.announced.length === 0) return undefined;
  const byId = new Map(players.map((p) => [p.id, p]));
  return (element) => {
    const p = byId.get(element);
    if (!p?.code || !sheets.announced.includes(p.team)) return undefined;
    return sheets.players[p.code] ?? "out";
  };
}

/**
 * Where a player is on his club's official team sheet, until his match kicks
 * off. Sheets always come out after the FPL deadline, so this only ever shows
 * on the real lineups, never on the pre-deadline squads.
 */
function sheetStatus(p: Player | undefined, ctx: Ctx): SheetStatus | null {
  if (!ctx.sheets || !p?.code) return null;
  const games = gamesOf(p.teamId, ctx.gw);
  if (games.length === 0 || games.some((f) => f.started)) return null;
  if (!ctx.sheets.announced.includes(p.team)) return null;
  return ctx.sheets.players[p.code] ?? "out";
}

const SHEET_LABELS: Record<SheetStatus, string> = { start: "Starting", bench: "Bench", out: "Not in squad" };
const SHEET_TONES: Record<SheetStatus, TagTone> = { start: "good", bench: "warn", out: "bad" };

function SheetTag({ p, ctx }: { p: Player | undefined; ctx: Ctx }) {
  const status = sheetStatus(p, ctx);
  if (!status) return null;
  return (
    <Tag tone={SHEET_TONES[status]} className="ts">
      {SHEET_LABELS[status]}
    </Tag>
  );
}

const POSITION_ORDER: Record<Player["position"], number> = { GKP: 0, DEF: 1, MID: 2, FWD: 3 };

/** Both current squads by position, for before the deadline when the XIs aren't known yet. */
function SquadPreview({ home, away, ctx }: { home: number; away: number; ctx: Ctx }) {
  const squad = (entry: number) =>
    ctx.data.playerList
      .filter((p) => ctx.data.owners.get(p.id) === entry)
      .sort((a, b) => POSITION_ORDER[a.position] - POSITION_ORDER[b.position] || b.totalPoints - a.totalPoints);
  const h = squad(home);
  const a = squad(away);
  if (h.length === 0 && a.length === 0) return <p className="hint lv-pad">Squads appear once the deadline passes.</p>;
  const cell = (list: Player[], i: number) => {
    const p = list[i];
    if (!p) return <div className="lv-row empty" />;
    const groupEnd = i < list.length - 1 && p.position !== list[i + 1].position;
    return (
      <div className={`lv-row ${groupEnd ? "group-end" : ""}`}>
        <div className="lv-row-main static">
          <Shirt teamId={p.teamId} gk={p.position === "GKP"} ctx={ctx} />
          <span className="lv-row-body">
            <span className="lv-row-name">
              {p.name} <InjuryFlag p={p} />
            </span>
            <FixtureLines teamId={p.teamId} ctx={ctx} />
          </span>
          <span />
        </div>
      </div>
    );
  };
  return (
    <>
      <p className="hint lv-pad lv-squad-note">Squads as they stand now. Who starts is only known at the deadline.</p>
      <div className="lv-lineups" role="group" aria-label="Squads">
        {Array.from({ length: Math.max(h.length, a.length) }, (_, i) => [
          <Fragment key={`h${i}`}>{cell(h, i)}</Fragment>,
          <Fragment key={`a${i}`}>{cell(a, i)}</Fragment>,
        ])}
      </div>
    </>
  );
}

const STAT_LABELS: Record<string, string> = {
  minutes: "Minutes played",
  goals_scored: "Goals",
  assists: "Assists",
  clean_sheets: "Clean sheet",
  goals_conceded: "Goals conceded",
  own_goals: "Own goals",
  penalties_saved: "Penalties saved",
  penalties_missed: "Penalties missed",
  yellow_cards: "Yellow cards",
  red_cards: "Red cards",
  saves: "Saves",
  bonus: "Bonus",
  defensive_contribution: "Defensive contribution",
};

/** Stats where "×3" means something (not minutes or the defensive-contribution total). */
const COUNTED = new Set(["goals_scored", "assists", "own_goals", "penalties_saved", "penalties_missed", "yellow_cards", "red_cards", "saves", "goals_conceded"]);

/** "63 mins, 1 GS, 13 DC": the stats that matter, only when they happened. */
function statParts(p: LivePlayer): string[] {
  const s = p.stats;
  const out: string[] = [];
  // Only when he didn't play the lot: the clock says the rest.
  if (s.minutes && s.minutes < 90 && p.status === "played") out.push(`${s.minutes}\u00a0mins`);
  if (s.goals_scored) out.push(`${s.goals_scored}\u00a0GS`);
  if (s.assists) out.push(`${s.assists}\u00a0A`);
  // FPL records a clean sheet for anyone on the pitch, but forwards get no points for it.
  if (s.clean_sheets && p.position !== "FWD") out.push(`${s.clean_sheets}\u00a0CS`);
  if (s.goals_conceded && (p.position === "GKP" || p.position === "DEF")) out.push(`${s.goals_conceded}\u00a0GC`);
  if (s.saves) out.push(`${s.saves}\u00a0S`);
  if (s.penalties_saved) out.push(`${s.penalties_saved}\u00a0PS`);
  if (s.penalties_missed) out.push(`${s.penalties_missed}\u00a0PM`);
  if (s.own_goals) out.push(`${s.own_goals}\u00a0OG`);
  if (p.bonus) out.push(`${p.bonus}\u00a0B`);
  if (p.provisionalBonus) out.push(`${p.provisionalBonus}\u00a0B*`);
  // Once it's worth points. Who's close is on the Bonus tab, and every number is a tap away.
  if (p.breakdown.some(([stat, , pts]) => stat === "defensive_contribution" && pts > 0)) out.push(`${s.defensive_contribution}\u00a0DC`);
  if (s.yellow_cards) out.push(`${s.yellow_cards}\u00a0YC`);
  if (s.red_cards) out.push(`${s.red_cards}\u00a0RC`);
  return out;
}

/** The match minute, or "Live": FPL's Draft API often reports 0 minutes for a match under way. */
function clock(f: LiveFixture): string {
  return f.minutes > 0 ? `${f.minutes}'` : "Live";
}

/** ["NFO 0 - 1 COV", "FT"], ["BHA 1 - 0 ARS", "67'"] or ["LEE v CRY", "Sun 13:00"]: the match, then when. */
/** [match, when, under way now] per fixture. */
function fixtureLines(teamId: number, ctx: Ctx): [string, string, boolean][] {
  const games = gamesOf(teamId, ctx.gw);
  if (games.length === 0) return [["No game this week", "", false]];
  return games.map((f) => {
    const h = ctx.clubs.get(f.teamH)?.short ?? "?";
    const a = ctx.clubs.get(f.teamA)?.short ?? "?";
    if (!f.started) return [`${h} v ${a}`, f.kickoff ? formatKickoff(f.kickoff, true) : "TBC", false];
    if (f.finishedProvisional) return [`${h} ${f.scoreH ?? 0}-${f.scoreA ?? 0} ${a}`, "FT", false];
    return [`${h} ${f.scoreH ?? 0}-${f.scoreA ?? 0} ${a}`, clock(f), true];
  });
}

/** One line per fixture. In a narrow column it breaks cleanly between the match and the time. */
function FixtureLines({ teamId, ctx }: { teamId: number; ctx: Ctx }) {
  return (
    <>
      {fixtureLines(teamId, ctx).map(([match, when, live]) => (
        <span key={match} className="lv-row-fix">
          <span>{match}</span> {when && <span className={live ? "lv-clock" : undefined}>{when}</span>}
        </span>
      ))}
    </>
  );
}

function Shirt({ teamId, gk, ctx }: { teamId: number; gk: boolean; ctx: Ctx }) {
  const [failed, setFailed] = useState(false);
  const club = ctx.clubs.get(teamId);
  if (!club || failed) return <span className="lv-shirt fallback">{club?.short ?? "?"}</span>;
  return (
    <img
      className="lv-shirt"
      src={shirtUrl(club.code, gk)}
      alt=""
      width={28}
      height={28}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/** Anything unusual about him: coming on for someone, going off, or a blank nobody can cover. */
function rowNote(p: LivePlayer, squad: LiveSquad, ctx: Ctx): { cls: "in" | "out" | "wait"; text: string } | null {
  const other = (p.subFor ? ctx.data.players.get(p.subFor)?.name : undefined) ?? "a starter";
  // Until FPL confirms the subs they are our projection of what will happen.
  const pending = ctx.phase !== "done" && !squad.officialSubs;
  const why = p.status === "not-in-squad" ? "Not in squad" : p.status === "no-game" ? "No match this week" : pending ? "Didn't play" : "0 mins";
  if (p.subbedIn) return { cls: "in", text: pending ? `Will come on for ${other}` : `Came on for ${other}` };
  if (p.subbedOut) return { cls: "out", text: pending || p.status === "not-in-squad" ? `${why}, ${other} will come on` : `${why}, replaced by ${other}` };
  if (!p.counts) return p.status === "not-in-squad" || p.status === "no-game" ? { cls: "wait", text: why } : null;
  if (p.status === "on-bench") return { cls: "wait", text: "On the bench" };
  if (pitchState(p.status) === "off") {
    const what = p.status === "did-not-play" ? "Didn't play" : why;
    return { cls: "out", text: `${what}, ${ctx.phase === "done" ? "no sub could come on" : "no sub available yet"}` };
  }
  return null;
}

/** One player: who he is, how he's done or when he plays, and his points in a box that says where his week is. */
function PlayerRow({ p, squad, ctx }: { p: LivePlayer; squad: LiveSquad; ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const player = ctx.data.players.get(p.element);
  const state = pitchState(p.status);
  const parts = statParts(p);
  const note = rowNote(p, squad, ctx);
  const xp = expectedAtDeadline(ctx);
  const games = gamesOf(p.teamId, ctx.gw);
  const next = games.every((f) => !f.started) ? nextGame(p, ctx) : null;
  const benchSlot = !p.counts && p.slot > ctx.data.rules.play;
  const benchNo = benchSlot ? (p.position === "GKP" ? "GK" : String(p.slot - ctx.data.rules.play - 1)) : null;
  return (
    <div className={`lv-row ${state}${p.counts ? "" : " spare"}`} data-player={p.element}>
      <button className="lv-row-main" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Shirt teamId={p.teamId} gk={p.position === "GKP"} ctx={ctx} />
        <span className="lv-row-body">
          <span className="lv-row-name">
            {benchNo && <span className="lv-bench-no">{benchNo}</span>}
            {player?.name ?? NEW_PLAYER}
          </span>
          <SheetTag p={player} ctx={ctx} />
          {note && <span className={`lv-note ${note.cls}`}>{note.text}</span>}
          {parts.length > 0 && <span className="lv-row-stats">{parts.join(", ")}</span>}
          {next ? <span className="lv-row-fix">{next.text}</span> : games.length > 0 && <FixtureLines teamId={p.teamId} ctx={ctx} />}
        </span>
        <span className="lv-row-pts">
          {/* A dash, not 0, for someone whose match hasn't started: he hasn't blanked yet. */}
          <span className={`pt-pts row ${state}`}>{state === "waiting" && p.points === 0 ? "–" : p.points}</span>
          <span className="sr-only">points, {PITCH_LABELS[state].toLowerCase()}</span>
          {xp && (
            <span className="xp" title="Expected points">
              <span className="sr-only">expected </span>
              {xp(p).toFixed(1)}
            </span>
          )}
        </span>
      </button>
      {open && (
        <>
          <Breakdown p={p} />
          <a className="link lv-row-link" href={`#/player/${p.element}`}>
            {player?.name ?? "Player"}'s page ›
          </a>
        </>
      )}
    </div>
  );
}

function Breakdown({ p }: { p: LivePlayer }) {
  const lines = p.breakdown.filter(([, , pts]) => pts !== 0);
  const total = p.points;
  if (lines.length === 0 && p.provisionalBonus === 0) return <div className="lv-breakdown muted">No points yet.</div>;
  return (
    <ul className="lv-breakdown plain">
      {lines.map(([stat, value, pts]) => (
        <li key={stat}>
          <span>
            {STAT_LABELS[stat] ?? stat}
            {COUNTED.has(stat) && value > 1 && <span className="muted"> ×{value}</span>}
          </span>
          <span className={pts < 0 ? "pts-neg" : undefined}>{pts > 0 ? `+${pts}` : pts}</span>
        </li>
      ))}
      {p.provisionalBonus > 0 && (
        <li>
          <span>Bonus (provisional)</span>
          <span>+{p.provisionalBonus}</span>
        </li>
      )}
      <li className="total">
        <span>Total</span>
        <span>{total}</span>
      </li>
    </ul>
  );
}

// ---------------------------------------------------------------- performers

function Performers({ ctx }: { ctx: Ctx }) {
  const { best, benched } = useMemo(() => topPerformers(ctx.matches, 5), [ctx.matches]);
  if (best.length === 0) return null;
  const starsCard = (full: boolean) => {
            const name = (id: number) => ctx.data.labels.get(id) ?? "Someone";
            const names = shareNames(ctx.data);
            // Full: the top 15 each way rather than 5, side by side on a wide card.
            const lists = full ? topPerformers(ctx.matches, 15) : { best, benched };
            lists.best = lists.best.filter((r) => r.points > 0);
            const rows = (list: Performer[]) =>
              linesRows(
                list.map((r) => ({ id: r.entryId, label: names.players.get(r.element) ?? "Someone", detail: name(r.entryId), shirt: shirtOf(names, r.element), value: String(r.points) })),
                ctx.myTeam,
              );
            const live = ctx.phase === "live";
            const star = best[0];
            return sectionCard(ctx.data, {
              title: "Stars and regrets",
              subtitle: `Gameweek ${ctx.gw.event}`,
              tag: live ? { text: "Live", tone: "live" } : undefined,
              wide: full,
              blocks: (full ? (x: ShareBlock[]) => [{ kind: "columns" as const, columns: x.map((b) => [b]) }] : (x: ShareBlock[]) => x)([
                { kind: "lines", title: "Top scorers", rows: rows(lists.best) },
                ...(lists.benched.length ? [{ kind: "lines" as const, title: "Left on the bench", rows: rows(lists.benched) }] : []),
              ]),
              caption: `GW${ctx.gw.event} star: ${ctx.data.players.get(star.element)?.name ?? "Someone"} with ${star.points} for ${name(star.entryId)}.`,
              file: `stars-gw${ctx.gw.event}${full ? "-full" : ""}`,
            });
  };
  return (
    <section>
      <SectionHead title="Stars and regrets">
        <ShareButton
          what={`gameweek ${ctx.gw.event}'s stars and regrets`}
          card={() => starsCard(false)}
          full={() => starsCard(true)}
        />
      </SectionHead>
      <div className="two-col">
        <PerformerList title="Top scorers" rows={best} ctx={ctx} />
        <PerformerList title="Left on the bench" rows={benched} ctx={ctx} empty="Nobody who scored is on a bench." />
      </div>
    </section>
  );
}

function PerformerList({ title, rows, ctx, empty }: { title: string; rows: Performer[]; ctx: Ctx; empty?: string }) {
  return (
    <div className="card">
      <h3 className="card-title">{title}</h3>
      {rows.length === 0 && <p className="hint">{empty}</p>}
      <ol className="plain lv-perf">
        {rows.map((r) => {
          const player = ctx.data.players.get(r.element);
          return (
            <li key={r.element} className={r.entryId === ctx.myTeam ? "is-mine" : undefined}>
              <Shirt teamId={player?.teamId ?? 0} gk={player?.position === "GKP"} ctx={ctx} />
              <span className="lv-perf-name">
                <PlayerName id={r.element} data={ctx.data} detail={false} />
                <span className="player-meta">
                  {" "}
                  <Manager id={r.entryId} data={ctx.data} />
                </span>
              </span>
              <strong>{r.points}</strong>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- bonus

// ---------------------------------------------------------------- table

function TableView({ ctx }: { ctx: Ctx }) {
  const { gw, phase, data, myTeam } = ctx;
  const before = new Map(computeStandings(data.league, gw.event - 1).map((r) => [r.entryId, r.rank]));
  const moves = new Map(ctx.table.map((r) => [r.entryId, (before.get(r.entryId) ?? r.rank) - r.rank]));
  const week = new Map<number, { score: number; against: number }>();
  if (phase !== "upcoming") {
    for (const m of ctx.matches) {
      if (!m.home || !m.away) continue;
      week.set(m.homeEntry, { score: m.home.score, against: m.away.score });
      week.set(m.awayEntry, { score: m.away.score, against: m.home.score });
    }
  }
  /** Full adds the last five (this week included; no room for it at phone size), each record, difference and points scored. */
  const liveTableCard = (full: boolean) =>
    sectionCard(data, {
      title: phase === "live" ? "Live table" : `Table after GW${gw.event}`,
      subtitle: phase === "live" ? `If gameweek ${gw.event} ended now` : `Gameweek ${gw.event}`,
      tag: phase === "live" ? { text: "Live", tone: "live" } : undefined,
      wide: full,
      blocks: [
        {
          kind: "table",
          columns: full ? ["Manager", "Form", "GW", "W-D-L", "+/-", "Scored", "Pts"] : ["Manager", "GW", "Pts"],
          rows: ctx.table.map((r) => {
            const moved = moves.get(r.entryId) ?? 0;
            const wk = week.get(r.entryId);
            const res = wk ? (wk.score > wk.against ? "good" : wk.score < wk.against ? "bad" : undefined) : undefined;
            return {
              mine: r.entryId === myTeam,
              cells: [
                `${r.rank}  ${data.labels.get(r.entryId) ?? "Someone"}${moved > 0 ? `  ▲${moved}` : moved < 0 ? `  ▼${-moved}` : ""}`,
                ...(full ? [{ text: "", form: r.results.slice(-5) }] : []),
                { text: wk ? `${wk.score}-${wk.against}` : "–", tone: res },
                ...(full ? [`${r.won}-${r.drawn}-${r.lost}`, signed(r.pointsFor - r.pointsAgainst), String(r.pointsFor)] : []),
                String(r.total),
              ],
            };
          }),
        },
      ],
      caption: `${phase === "live" ? "Live table" : `Table after GW${gw.event}`}: ${data.labels.get(ctx.table[0]?.entryId ?? 0) ?? "Someone"} top.`,
      file: `${phase === "live" ? "live-table" : "table"}-gw${gw.event}${full ? "-full" : ""}`,
    });
  return (
    <section>
      <SectionHead title={phase === "upcoming" ? `Table before gameweek ${gw.event}` : phase === "live" ? "Live table" : `Table after gameweek ${gw.event}`}>
        {phase === "live" && <span className="phase phase-live">Live</span>}
        {phase !== "upcoming" && (
          <ShareButton
            what="the table"
            card={() => liveTableCard(false)}
            full={() => liveTableCard(true)}
          />
        )}
      </SectionHead>
      <p className="hint">
        {phase === "upcoming"
          ? "Nothing played yet. Once games start, this shows where everyone would finish if it ended there."
          : phase === "live"
            ? "Where everyone would be if every match ended now. Arrows show places gained or lost since the start of the week."
            : "Arrows show places gained or lost this week."}
      </p>
      <StandingsTable rows={ctx.table} myTeam={myTeam} live={phase === "upcoming" ? undefined : { moves, week }} />
    </section>
  );
}

const DEFAULT_DEFCON = { limit: { GKP: 0, DEF: 10, MID: 12, FWD: 12 }, points: { GKP: 0, DEF: 2, MID: 2, FWD: 2 } };

function BonusView({ ctx }: { ctx: Ctx }) {
  // Everyone's BPS, so the card can pick the bonus places plus league players close to them.
  const table = useMemo(() => new Map(bonusTable(ctx.gw, Infinity).map((t) => [t.fixture.id, t.rows])), [ctx.gw]);
  const defcon = ctx.data.rules.defcon ?? DEFAULT_DEFCON;
  const defcons = useMemo(() => {
    const info = new Map<number, PlayerInfo>(ctx.data.playerList.map((p) => [p.id, { position: p.position, teamId: p.teamId }]));
    return defconTable(ctx.gw, info, defcon.limit);
  }, [ctx.gw, ctx.data.playerList, defcon]);
  return (
    <section>
      <h2>Bonus points</h2>
      <Explainer>
        <p>
          The three best BPS (bonus points system scores) in each match get 3, 2 and 1 bonus points. Ties share. While a
          match is on, this is our working-out from the live BPS, so it can change. After full time FPL checks the match
          and confirms it.
        </p>
        <p>
          While a match is on, each one shows the bonus places plus anyone in the league within {NEAR_BONUS} BPS of
          them. After full time it shows who got the bonus.
        </p>
        <p>
          Defensive contributions (DefCon): a defender gets {defcon.points.DEF} points for {defcon.limit.DEF} clearances,
          blocks, interceptions and tackles in a match; a midfielder or forward needs {defcon.limit.MID}, and ball
          recoveries count too. While a match is on, it lists who has got there and who is close.
        </p>
      </Explainer>
      {ctx.gw.fixtures.every((f) => !f.started) && <p className="notice">Bonus appears once matches start.</p>}
      {fixtureDays(ctx.gw.fixtures).map((d) => (
        <Fragment key={d.key}>
          <h3 className="lv-day">{d.label}</h3>
          {d.started.map((f) => (
            <BonusCard
              key={f.id}
              f={f}
              rows={table.get(f.id) ?? []}
              defcons={defcons.get(f.id) ?? []}
              points={defcon.points}
              ctx={ctx}
              startOpen={startsOpen(f, ctx, [...(table.get(f.id) ?? []).filter((r) => r.bonus > 0), ...(defcons.get(f.id) ?? []).filter((r) => r.earned)])}
            />
          ))}
          {d.upcoming.length > 0 && <UpcomingList list={d.upcoming} ctx={ctx} />}
        </Fragment>
      ))}
    </section>
  );
}

/** League players this close to the last bonus place are worth watching. */
const NEAR_BONUS = 5;

const STATE_TAGS: Record<Exclude<FxState, "upcoming">, [TagTone, string]> = {
  live: ["live", "Live"],
  waiting: ["warn", "Waiting for FPL"],
  done: ["good", "Confirmed"],
};

function BonusCard({
  f,
  rows,
  defcons,
  points,
  ctx,
  startOpen,
}: {
  f: LiveFixture;
  rows: BonusRow[];
  defcons: DefconRow[];
  points: Record<Player["position"], number>;
  ctx: Ctx;
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  // Everyone in the match, not just the bonus places (owner's request, Dec 2026).
  const [everyone, setEveryone] = useState(false);
  const state = fxState(f) as Exclude<FxState, "upcoming">;
  const [tone, label] = STATE_TAGS[state];
  const winners = rows.filter((r) => r.bonus > 0);
  const line = Math.min(...winners.map((r) => r.bps));
  // While it's on, league players close enough to catch up are worth watching. After full time, only the bonus counts.
  const short = rows.filter((r) => r.bonus > 0 || (state === "live" && ctx.owners.has(r.element) && r.bps >= line - NEAR_BONUS));
  const shown = everyone ? rows : short;
  const dcShown = state === "live" ? defcons : defcons.filter((r) => r.earned);
  const name = (id: number) => ctx.data.players.get(id)?.name ?? String(id);
  return (
    <article className={`card lv-fx lv-bonus-card ${state === "live" ? "is-live" : ""}`}>
      <button className="fold-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="fold-row">
          <span className="lv-fx-title">{scoreLine(f, ctx)}</span>
          <Tag tone={tone}>{label}</Tag>
        </span>
        <span className="fold-row fold-meta">
          <span className={state === "live" ? "lv-clock" : undefined}>{stateText(f)}</span>
          {!open && winners.length > 0 && (
            <span className="fold-summary">{winners.map((r) => `${name(r.element)} ${r.bonus}`).join(" · ")}</span>
          )}
        </span>
      </button>
      {open && (
        <>
          {shown.length === 0 && <p className="hint">No bonus points scores yet.</p>}
          {shown.length > 0 && (
          <table className="data lv-bonus">
            <thead>
              <tr>
                <th className="lv-bonus-pts">
                  <span className="sr-only">Bonus</span>
                </th>
                <th className="left">Player</th>
                <th className="left">Owner</th>
                <th className="num">BPS</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <OwnedRow key={r.element} element={r.element} ctx={ctx} lead={r.bonus > 0 ? <span className={`lv-b b${r.bonus}`}>{r.bonus}</span> : null}>
                  <td className="num">{r.bps}</td>
                </OwnedRow>
              ))}
            </tbody>
          </table>
          )}
          {rows.length > short.length && (
            <button type="button" className="link lv-bonus-all" onClick={() => setEveryone((v) => !v)} aria-expanded={everyone}>
              {everyone ? "Show just the bonus places" : `Show all ${rows.length} players' BPS`}
            </button>
          )}
          <DefconList rows={dcShown} points={points} ctx={ctx} empty={state === "live" ? "Nobody close yet." : "Nobody earned it."} />
        </>
      )}
    </article>
  );
}

/** One player row in the bonus and DefCon tables: a lead cell, his name, his owner, then the caller's cells. */
function OwnedRow({ element, ctx, lead, children }: { element: number; ctx: Ctx; lead: ReactNode; children: ReactNode }) {
  const owner = ctx.owners.get(element);
  return (
    <tr className={owner?.entryId === ctx.myTeam ? "mine" : undefined}>
      <td className="lv-bonus-pts">{lead}</td>
      <td className="left">
        <PlayerName id={element} data={ctx.data} detail={false} />{" "}
        <span className="player-meta">{ctx.data.players.get(element)?.team}</span>
      </td>
      <td className="left lv-bonus-owner">
        {owner ? (
          <>
            <Manager id={owner.entryId} data={ctx.data} mine={ctx.myTeam} />
            {!owner.counts && <span className="player-meta"> bench</span>}
          </>
        ) : null}
      </td>
      {children}
    </tr>
  );
}

function DefconList({
  rows,
  points,
  ctx,
  empty,
}: {
  rows: DefconRow[];
  points: Record<Player["position"], number>;
  ctx: Ctx;
  empty: string;
}) {
  return (
    <>
      <div className="lv-dc-head">Defensive contributions</div>
      {rows.length === 0 ? (
        <p className="hint lv-pad">{empty}</p>
      ) : (
        <table className="data lv-bonus">
          <thead>
            <tr>
              <th className="lv-bonus-pts">
                <span className="sr-only">Points</span>
              </th>
              <th className="left">Player</th>
              <th className="left">Owner</th>
              <th className="num">Count</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const player = ctx.data.players.get(r.element);
              return (
                <OwnedRow
                  key={r.element}
                  element={r.element}
                  ctx={ctx}
                  lead={r.earned ? <span className="lv-b dc">+{player ? points[player.position] : 2}</span> : null}
                >
                  <td className={`num lv-dc-count ${r.earned ? "earned" : ""}`}>
                    {r.value}/{r.limit}
                  </td>
                </OwnedRow>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

// ---------------------------------------------------------------- fixtures

function FixturesView({ ctx }: { ctx: Ctx }) {
  const info = useMemo(
    () => new Map<number, PlayerInfo>(ctx.data.playerList.map((p) => [p.id, { position: p.position, teamId: p.teamId }])),
    [ctx.data.playerList],
  );
  const limits = (ctx.data.rules.defcon ?? DEFAULT_DEFCON).limit;
  return (
    <section>
      <h2>Premier League fixtures</h2>
      <p className="lv-legend">
        <span>
          <span className="lv-badge g">G</span> goal
        </span>
        <span>
          <span className="lv-badge a">A</span> assist
        </span>
        <span>
          <span className="lv-card y" /> <span className="lv-card r" /> card
        </span>
        <span>
          <span className="lv-badge b">B</span> bonus
        </span>
        <span>
          <span className="lv-badge dc">DC</span> DefCon
        </span>
      </p>
      {fixtureDays(ctx.gw.fixtures).map((d) => (
        <Fragment key={d.key}>
          <h3 className="lv-day">{d.label}</h3>
          {d.started.map((f) => {
            const impacts = fixtureImpacts(f, ctx.gw, info, limits);
            return (
              <FixtureCard key={f.id} f={f} ctx={ctx} impacts={impacts} startOpen={startsOpen(f, ctx, [...impacts.home, ...impacts.away])} />
            );
          })}
          {d.upcoming.length > 0 && <UpcomingList list={d.upcoming} ctx={ctx} />}
        </Fragment>
      ))}
    </section>
  );
}

function FixtureCard({
  f,
  ctx,
  impacts,
  startOpen,
}: {
  f: LiveFixture;
  ctx: Ctx;
  impacts: { home: Impact[]; away: Impact[] };
  startOpen: boolean;
}) {
  const [open, setOpen] = useOpen(`f${f.id}`, startOpen);
  const live = fxState(f) === "live";
  const side = (teamId: number, right?: boolean) => (
    <span className={`lv-fx-side ${right ? "right" : ""}`}>
      <Shirt teamId={teamId} gk={false} ctx={ctx} />
      <span className="lv-fx-team">{ctx.clubs.get(teamId)?.short}</span>
    </span>
  );
  const hasReport = impacts.home.length > 0 || impacts.away.length > 0;
  // Folded: the league's players who scored in this match, best first.
  const owned = [...impacts.home, ...impacts.away]
    .filter((i) => ctx.data.owners.get(i.element) && i.points > 0)
    .sort((a, b) => Number(isMine(b.element, ctx)) - Number(isMine(a.element, ctx)) || b.points - a.points);
  const summary = owned
    .slice(0, 3)
    .map((i) => `${ctx.data.players.get(i.element)?.name ?? i.element} ${i.points}`)
    .join(" · ");
  return (
    <article className={`card lv-fx ${live ? "is-live" : ""}`}>
      <button className="fold-btn" data-card={`f${f.id}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={!hasReport}>
        <span className="lv-fx-top">
          {side(f.teamH)}
          <span className="lv-fx-mid">
            <span className="lv-fx-score">
              {f.scoreH ?? 0} – {f.scoreA ?? 0}
            </span>
            <span className={live ? "lv-fx-state lv-clock" : "lv-fx-state"}>{stateText(f)}</span>
          </span>
          {side(f.teamA, true)}
        </span>
        {!open && summary && (
          <span className="fold-summary lv-fx-summary">
            {summary}
            {owned.length > 3 && ` · +${owned.length - 3} more`}
          </span>
        )}
      </button>
      {open && hasReport && (
        // One grid for both teams, so the owned rows and the unowned lines sit level across the card.
        <div className="lv-fx-cols">
          <OwnedList list={impacts.home} ctx={ctx} />
          <OwnedList list={impacts.away} ctx={ctx} />
          <UnownedLine list={impacts.home} ctx={ctx} />
          <UnownedLine list={impacts.away} ctx={ctx} />
        </div>
      )}
    </article>
  );
}

/** Matches still to play on one day: a line each with the kick-off time. */
function UpcomingList({ list, ctx }: { list: LiveFixture[]; ctx: Ctx }) {
  return (
    <div className="card lv-upcoming">
      {list.map((f) => (
        <div key={f.id} className="lv-up-row">
          <span className="lv-up-time">{f.kickoff ? kickoffTime(f.kickoff) : "TBC"}</span>
          <span className="lv-up-teams">
            <Shirt teamId={f.teamH} gk={false} ctx={ctx} />
            {ctx.clubs.get(f.teamH)?.short} v {ctx.clubs.get(f.teamA)?.short}
            <Shirt teamId={f.teamA} gk={false} ctx={ctx} />
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- fixture order and folding

type FxState = "upcoming" | "live" | "waiting" | "done";

/** Not started, being played, full time but FPL still checking, or checked and final. */
function fxState(f: LiveFixture): FxState {
  if (!f.started) return "upcoming";
  if (!f.finishedProvisional) return "live";
  return f.finished ? "done" : "waiting";
}

/** "67'" while it's on, "15:00 · FT" after. */
function stateText(f: LiveFixture): string {
  if (fxState(f) === "live") return clock(f);
  return f.kickoff ? `${kickoffTime(f.kickoff)} · FT` : "FT";
}

function scoreLine(f: LiveFixture, ctx: Ctx): string {
  return `${ctx.clubs.get(f.teamH)?.short ?? "?"} ${f.scoreH ?? 0} – ${f.scoreA ?? 0} ${ctx.clubs.get(f.teamA)?.short ?? "?"}`;
}

/**
 * The gameweek's matches by day, in kick-off order, in the viewer's own time
 * zone. Matches without a date go last. The same order before, during and
 * after the gameweek, so nothing jumps about.
 */
function fixtureDays(fixtures: LiveFixture[]): { key: string; label: string; started: LiveFixture[]; upcoming: LiveFixture[] }[] {
  const sorted = [...fixtures].sort(
    (a, b) => (a.kickoff ? 0 : 1) - (b.kickoff ? 0 : 1) || (a.kickoff ?? "").localeCompare(b.kickoff ?? "") || a.id - b.id,
  );
  const days = new Map<string, { key: string; label: string; started: LiveFixture[]; upcoming: LiveFixture[] }>();
  for (const f of sorted) {
    const key = f.kickoff ? new Date(f.kickoff).toDateString() : "tbc";
    if (!days.has(key)) days.set(key, { key, label: f.kickoff ? dayLabel(f.kickoff) : "Date to be confirmed", started: [], upcoming: [] });
    days.get(key)![f.started ? "started" : "upcoming"].push(f);
  }
  return [...days.values()];
}

/** "Today", "Tomorrow", "Yesterday", or "Saturday 10 October". */
function dayLabel(iso: string): string {
  const day = new Date(iso);
  const today = new Date();
  const diff = Math.round(
    (new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() -
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
      86_400_000,
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

function kickoffTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** The viewer owns this player: in this gameweek's lineup once it's out, else in their squad now. */
function isMine(element: number, ctx: Ctx): boolean {
  if (ctx.myTeam === null) return false;
  const picks = ctx.gw.picks[ctx.myTeam]?.picks;
  return picks ? picks.some((p) => p.element === element) : ctx.data.owners.get(element) === ctx.myTeam;
}

/**
 * Open while it's being played. Once it's over, open only if one of the viewer's
 * players is in what the card shows (scored, got bonus, earned DefCon). Otherwise folded.
 */
function startsOpen(f: LiveFixture, ctx: Ctx, shown: { element: number }[]): boolean {
  const state = fxState(f);
  if (state === "live") return true;
  return state !== "upcoming" && shown.some((r) => isMine(r.element, ctx));
}

/** Owned players get a row each: name and points on top, what they did and who owns them below. */
function OwnedList({ list, ctx }: { list: Impact[]; ctx: Ctx }) {
  return (
    <div className="lv-imp-list">
      {list
        .filter((i) => ctx.data.owners.get(i.element))
        .map((i) => {
          const owner = ctx.data.owners.get(i.element)!;
          const mine = owner === ctx.myTeam;
          return (
            <div key={i.element} className={`lv-imp ${mine ? "mine" : ""}`}>
              <span className="lv-imp-name">
                <PlayerName id={i.element} data={ctx.data} detail={false} />
              </span>
              <span className="lv-imp-pts">{i.points}</span>
              <span className="lv-imp-badges">
                <Badges i={i} />
              </span>
              <span className={`lv-owner ${mine ? "mine" : ""}`}>{ctx.data.labels.get(owner)}</span>
            </div>
          );
        })}
    </div>
  );
}

/** Players nobody owns share one quiet line under their team's rows. */
function UnownedLine({ list, ctx }: { list: Impact[]; ctx: Ctx }) {
  const others = list.filter((i) => !ctx.data.owners.get(i.element));
  if (others.length === 0) return <span />;
  return (
    <p className="lv-imp-others">
      <span className="lv-imp-others-label">Unowned</span>
      {others.map((i) => (
        <span key={i.element} className="lv-imp-other">
          <PlayerName id={i.element} data={ctx.data} detail={false} /> <Badges i={i} />
        </span>
      ))}
    </p>
  );
}

function Badges({ i }: { i: Impact }) {
  const times = (n: number) => (n > 1 ? `×${n}` : "");
  return (
    <>
      {i.goals > 0 && <span className="lv-badge g">G{times(i.goals)}</span>}
      {i.assists > 0 && <span className="lv-badge a">A{times(i.assists)}</span>}
      {i.ownGoals > 0 && <span className="lv-badge bad">OG{times(i.ownGoals)}</span>}
      {i.pensSaved > 0 && <span className="lv-badge g">Pen saved</span>}
      {i.pensMissed > 0 && <span className="lv-badge bad">Pen missed</span>}
      {i.yellow > 0 && <span className="lv-card y" title="Yellow card" />}
      {i.red > 0 && <span className="lv-card r" title="Red card" />}
      {i.bonus > 0 && (
        <span className="lv-badge b" title={i.bonusProvisional ? "Provisional bonus" : "Bonus"}>
          B{i.bonus}
          {i.bonusProvisional ? "*" : ""}
        </span>
      )}
      {i.defcon && <span className="lv-badge dc">DC</span>}
    </>
  );
}

// ---------------------------------------------------------------- helpers


function firstKickoff(gw: LiveGameweek): string | null {
  return gw.fixtures.map((f) => f.kickoff).filter((k): k is string => !!k).sort()[0] ?? null;
}

function formatKickoff(iso: string, short = false): string {
  const d = new Date(iso);
  return d
    .toLocaleString(
      "en-GB",
      short
        ? { weekday: "short", hour: "2-digit", minute: "2-digit" }
        : { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
    )
    .replace(/ /g, "\u00a0");
}
