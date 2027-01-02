import { Fragment, useState, type ReactNode } from "react";
import { PITCH_LABELS, pitchKey, type PitchState } from "../../shared/share";
import type { PointsWhy, PredictedPlayer } from "../../shared/predict";
import type { Player } from "../../shared/types";
import { InjuryFlag, PlayerName, Segmented } from "./bits";
import type { LeagueData } from "./data";

type Position = Player["position"];
const POSITIONS: Position[] = ["GKP", "DEF", "MID", "FWD"];
const LABELS: Record<Position, string> = { GKP: "Keeper", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" };

const VIEWS = [
  { id: "positions", label: "Positions" },
  { id: "lineups", label: "Lineups" },
  { id: "pitch", label: "Pitch" },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** The view someone last picked, so every match they open starts there. */
function savedView(key: string, usual: View): View {
  try {
    const v = localStorage.getItem(key);
    return VIEWS.find((x) => x.id === v)?.id ?? usual;
  } catch {
    return usual;
  }
}

/** A player with his expected points and, once the gameweek is on, his real ones. */
export interface TeamPlayer extends PredictedPlayer {
  /** Points scored. Null while his match is still to come, left out before the gameweek starts. */
  scored?: number | null;
  /** Where his gameweek is: playing, played, to play... */
  state?: PitchState;
}

/** Is the pitch what a match opens to? (Its Share button then starts on the pitch picture.) */
export const pitchIsOpen = (live: boolean) => savedView(live ? "match-view" : "prediction-view", "positions") === "pitch";

export interface PredictedSide {
  name: string;
  /** The XI the expected points are for: the one picked, or the best one before the deadline. */
  xi: TeamPlayer[];
  /** Everyone else in the squad. */
  bench: TeamPlayer[];
  /** Once the gameweek is on: the players who count after auto-subs. */
  counting?: TeamPlayer[];
}

interface Shared {
  data: LeagueData;
  why: (element: number) => PointsWhy | null;
  /** His match, and how he got his points. Null until he has started one. */
  story?: (element: number) => { match: string; points: ReactNode } | null;
  shirt: (p: Player) => ReactNode;
  /** Official team news, once it's out. */
  news: (p: Player) => ReactNode;
  kickoff: (iso: string) => string;
  /** The player whose points are being explained. */
  picked: number | null;
  pick: (element: number) => void;
}

/**
 * A match, opened up: the same two XIs three ways (position by position, side
 * by side, on a pitch). Tapping a player in any of them shows where his number
 * comes from, right underneath. Once the gameweek is on, actual points lead
 * with the expected ones beside them, and `lineups` is the live line-ups.
 */
export function PredictedTeams({
  home,
  away,
  note,
  lineups,
  ...rest
}: { home: PredictedSide; away: PredictedSide; note: string; lineups?: ReactNode } & Omit<Shared, "picked" | "pick">) {
  // Remembered apart: people follow live matches by line-up, but size up the next one by position.
  const key = lineups ? "match-view" : "prediction-view";
  const [view, setView] = useState<View>(() => savedView(key, lineups ? "lineups" : "positions"));
  const [picked, setPicked] = useState<number | null>(null);
  const s: Shared = { ...rest, picked, pick: (el) => setPicked((now) => (now === el ? null : el)) };
  const change = (v: View) => {
    setView(v);
    setPicked(null);
    try {
      localStorage.setItem(key, v);
    } catch {
      // Private browsing: it just won't be remembered.
    }
  };
  return (
    <div className="pt">
      <Segmented options={VIEWS} value={view} onChange={change} label="How to show the teams" />
      {/* The key restarts the fade each time the view changes. */}
      <div className="pt-view" key={view}>
        {view === "positions" && <PositionsView home={home} away={away} s={s} />}
        {view === "lineups" && (lineups ?? <LineupsView home={home} away={away} s={s} />)}
        {view === "pitch" && <PitchView home={home} away={away} s={s} />}
      </div>
      <p className="hint pt-note">{note} Tap a player for more.</p>
      {!(lineups && view === "lineups") && (home.bench.length > 0 || away.bench.length > 0) && (
        <details className="pt-bench">
          <summary>Bench</summary>
          <Pairs left={home.bench} right={away.bench} s={s} />
        </details>
      )}
    </div>
  );
}

const total = (list: PredictedPlayer[]) => list.reduce((sum, p) => sum + p.points, 0);
const scoredTotal = (list: TeamPlayer[]) => list.reduce((sum, p) => sum + (p.scored ?? 0), 0);
const tenth = (n: number) => Math.round(n * 10) / 10;

function at(list: TeamPlayer[], pos: Position, data: LeagueData): TeamPlayer[] {
  return list.filter((p) => data.players.get(p.element)?.position === pos);
}

/** One bar per position, widest for the biggest total, with who has the edge. Each opens to show its players. */
function PositionsView({ home, away, s }: { home: PredictedSide; away: PredictedSide; s: Shared }) {
  const [open, setOpen] = useState<Position | null>(null);
  const live = home.counting !== undefined;
  const rows = POSITIONS.map((pos) => {
    const byPoints = (side: PredictedSide) =>
      at(side.counting ?? side.xi, pos, s.data).sort((a, b) => (b.scored ?? 0) - (a.scored ?? 0) || b.points - a.points);
    const [left, right] = [byPoints(home), byPoints(away)];
    const [hx, ax] = [home, away].map((side) => tenth(total(at(side.xi, pos, s.data))));
    return { pos, left, right, hx, ax, h: live ? scoredTotal(left) : hx, a: live ? scoredTotal(right) : ax };
  });
  const most = Math.max(1, ...rows.flatMap((r) => [r.h, r.a, r.hx, r.ax]));
  const show = (n: number) => (live ? String(n) : n.toFixed(1));
  const width = (n: number) => `${(Math.max(0, n) / most) * 100}%`;
  return (
    <>
      {rows.map(({ pos, left, right, h, a, hx, ax }) => {
        const gap = tenth(h - a);
        return (
          <div key={pos} className="pt-edge">
            <button
              type="button"
              className="pt-edge-head"
              aria-expanded={open === pos}
              onClick={() => {
                setOpen(open === pos ? null : pos);
              }}
            >
              <span className={`pt-edge-pts ${gap > 0 ? "ahead" : ""}`}>
                {show(h)}
                {live && <span className="xp">xP {hx.toFixed(1)}</span>}
              </span>
              <span className="pt-edge-mid">
                <strong>{LABELS[pos]}</strong>
                <span className="muted">{gap === 0 ? "Level" : `${gap > 0 ? home.name : away.name} +${show(Math.abs(gap))}`}</span>
              </span>
              <span className={`pt-edge-pts right ${gap < 0 ? "ahead" : ""}`}>
                {show(a)}
                {live && <span className="xp">xP {ax.toFixed(1)}</span>}
              </span>
              <span className="pt-edge-bars" aria-hidden="true">
                <span>
                  <i className={gap < 0 ? "behind" : undefined} style={{ width: width(h) }} />
                  {live && <b style={{ right: width(hx) }} />}
                </span>
                <span>
                  <i className={gap > 0 ? "behind" : undefined} style={{ width: width(a) }} />
                  {live && <b style={{ left: width(ax) }} />}
                </span>
              </span>
            </button>
            {open === pos && (
              <>
                <Pairs left={left} right={right} s={s} />
                {live && <StateKey states={pitchKey([...left, ...right].flatMap((p) => p.state ?? []))} />}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

/** Both XIs in two columns, position by position so the groups line up. */
function LineupsView({ home, away, s }: { home: PredictedSide; away: PredictedSide; s: Shared }) {
  return (
    <>
      {POSITIONS.map((pos) => (
        <div key={pos} className="pt-group">
          <Pairs left={at(home.xi, pos, s.data)} right={at(away.xi, pos, s.data)} s={s} />
        </div>
      ))}
    </>
  );
}

/** Two columns of players. The explanation opens across both, so the columns stay level. */
function Pairs({ left, right, s }: { left: TeamPlayer[]; right: TeamPlayer[]; s: Shared }) {
  return (
    <div className="pt-pairs">
      {Array.from({ length: Math.max(left.length, right.length) }, (_, i) => (
        <Fragment key={i}>
          <PlayerCell p={left[i]} s={s} />
          <PlayerCell p={right[i]} s={s} />
          {[left[i], right[i]].map((p) => p && p.element === s.picked && <Why key={p.element} p={p} s={s} />)}
        </Fragment>
      ))}
    </div>
  );
}

function PlayerCell({ p, s }: { p: TeamPlayer | undefined; s: Shared }) {
  const player = p && s.data.players.get(p.element);
  if (!p || !player) return <span />;
  const on = s.picked === p.element;
  return (
    <button type="button" className={`pt-player ${p.state ?? ""} ${on ? "on" : ""}`} aria-expanded={on} onClick={() => s.pick(p.element)}>
      {s.shirt(player)}
      <span className="pt-player-body">
        <span className="lv-row-name">
          {player.name} <InjuryFlag p={player} />
        </span>
        <Opponents why={s.why(p.element)} />
        {s.news(player)}
      </span>
      <span className="lv-row-pts">
        <Points p={p} />
      </span>
    </button>
  );
}

/** His points, with the expected ones underneath once the gameweek is on. A dash while he's still to play. */
function Points({ p }: { p: TeamPlayer }) {
  if (p.scored === undefined) return <>{p.points.toFixed(1)}</>;
  return (
    <>
      <span className={`pt-pts row ${p.state ?? ""}`}>{p.scored ?? "–"}</span>
      <span className="xp">{p.points.toFixed(1)}</span>
    </>
  );
}

/** "CHE (A)", coloured by difficulty, one per match. */
function Opponents({ why }: { why: PointsWhy | null }) {
  if (!why) return null;
  if (why.games.length === 0) return <span className="lv-row-fix">No game this week</span>;
  return (
    <span className="pt-opps">
      {why.games.map((g) => (
        <span key={g.fixture} className={`fdr fdr-${g.difficulty ?? 3}`}>
          {g.opponent} ({g.home ? "H" : "A"})
        </span>
      ))}
    </span>
  );
}

/** Home's XI from the top down, away's from the bottom up. */
function PitchView({ home, away, s }: { home: PredictedSide; away: PredictedSide; s: Shared }) {
  const line = (side: PredictedSide, pos: Position) => {
    const list = at(side.counting ?? side.xi, pos, s.data);
    const picked = list.find((p) => p.element === s.picked);
    return (
      <Fragment key={pos}>
        <div className="pt-line">
          {list.map((p) => {
            const player = s.data.players.get(p.element)!;
            return (
              <button
                key={p.element}
                type="button"
                className={`pt-token ${p.state ?? ""} ${picked === p ? "on" : ""}`}
                aria-expanded={picked === p}
                onClick={() => s.pick(p.element)}
              >
                {s.shirt(player)}
                <span className="pt-token-nums">
                  <strong className={`pt-pts ${p.state ?? ""}`}>{p.scored === undefined ? p.points.toFixed(1) : (p.scored ?? "–")}</strong>
                  {p.scored !== undefined && <span>{p.points.toFixed(1)}</span>}
                </span>
                <span className="pt-token-name">{player.name}</span>
                {p.state && <span className="sr-only">{PITCH_LABELS[p.state]}</span>}
              </button>
            );
          })}
        </div>
        {picked && <Why p={picked} s={s} />}
      </Fragment>
    );
  };
  const key = pitchKey([home, away].flatMap((side) => (side.counting ?? side.xi).map((p) => p.state)));
  return (
    <>
      <div className="pt-pitch">
        <div className="pt-half">
          <span className="pt-side">{home.name}</span>
          {POSITIONS.map((pos) => line(home, pos))}
        </div>
        <div className="pt-half">
          {[...POSITIONS].reverse().map((pos) => line(away, pos))}
          <span className="pt-side bottom">{away.name}</span>
        </div>
      </div>
      <StateKey states={key} />
    </>
  );
}

/** What each kind of points box means. Only the ones on show, and nothing when there's only one. */
export function StateKey({ states }: { states: PitchState[] }) {
  if (states.length < 2) return null;
  return (
    <p className="pt-key">
      {states.map((state) => (
        <span key={state}>
          <i className={`pt-pts ${state}`} aria-hidden="true" /> {PITCH_LABELS[state]}
        </span>
      ))}
    </p>
  );
}

const HOW_HARD = ["", "very easy", "easy", "average", "hard", "very hard"];

/** What a tap on a player opens: how he got his points once he has started, until then where his expected points come from. */
function Why({ p, s }: { p: TeamPlayer; s: Shared }) {
  const story = s.story?.(p.element);
  const player = s.data.players.get(p.element);
  if (!story || !player) return <WhyExpected p={p} s={s} />;
  return (
    <div className="pt-why">
      <p className="pt-why-head">
        <PlayerName id={p.element} data={s.data} />
        <span className="muted">{story.match}</span>
      </p>
      {story.points}
      <p className="pt-why-scored muted">
        Expected at the deadline <span>{p.points.toFixed(1)}</span>
      </p>
      <a className="link pt-why-link" href={`#/player/${p.element}`}>
        {player.name}'s page ›
      </a>
    </div>
  );
}

/** Where a player's expected points come from, as a sum that adds up. */
function WhyExpected({ p: { element, scored }, s }: { p: TeamPlayer; s: Shared }) {
  const why = s.why(element);
  const p = s.data.players.get(element);
  if (!why || !p) return null;
  const change = (n: number) => <span className={n > 0 ? "pts-pos" : n < 0 ? "pts-neg" : "muted"}>{n > 0 ? "+" : n < 0 ? "−" : ""}{Math.abs(n).toFixed(1)}</span>;
  return (
    <div className="pt-why">
      <p className="pt-why-head">
        <PlayerName id={element} data={s.data} />
        <strong>{scored === undefined ? "" : "xP "}{why.total.toFixed(1)}</strong>
      </p>
      {why.games.length === 0 ? (
        <p className="muted">No game this week, so no points.</p>
      ) : (
        <ul className="plain">
          <li>
            <span>
              Form {p.form.toFixed(1)}, season average {p.pointsPerGame.toFixed(1)}
              {why.forecast !== null && `, FPL's forecast ${why.forecast.toFixed(1)}`}
              {why.games.length > 1 && `, over ${why.games.length} matches`}
            </span>
            {why.usual.toFixed(1)}
          </li>
          {why.chance < 1 && (
            <li>
              <span>{why.chance === 0 ? p.news || "Not available" : `${Math.round(why.chance * 100)}% chance of playing`}</span>
              {change(why.fitness)}
            </li>
          )}
          {why.chance > 0 && (
            <>
              {why.share !== null && (
                <li>
                  <span>Played {Math.round(why.share * 100)}% of recent minutes</span>
                  {change(why.minutes)}
                </li>
              )}
              <li>
                <span>
                  {why.games
                    .map((g) => `${g.opponent} ${g.home ? "at home" : "away"}${g.kickoff ? `, ${s.kickoff(g.kickoff)}` : ""}${g.difficulty ? ` (${HOW_HARD[g.difficulty]})` : ""}`)
                    .join(" and ")}
                </span>
                {change(why.fixture)}
              </li>
            </>
          )}
        </ul>
      )}
      <a className="link pt-why-link" href={`#/player/${element}`}>
        {p.name}'s page ›
      </a>
    </div>
  );
}
