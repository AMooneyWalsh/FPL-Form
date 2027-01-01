import { Fragment, useState, type ReactNode } from "react";
import type { PointsWhy, PredictedPlayer } from "../../shared/predict";
import type { Player } from "../../shared/types";
import { InjuryFlag, PlayerName, Segmented } from "./bits";
import type { LeagueData } from "./data";

type Position = Player["position"];
const POSITIONS: Position[] = ["GKP", "DEF", "MID", "FWD"];
const LABELS: Record<Position, string> = { GKP: "Keeper", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" };

const VIEWS = [
  { id: "positions", label: "Positions" },
  { id: "lineups", label: "Line-ups" },
  { id: "pitch", label: "Pitch" },
] as const;
type View = (typeof VIEWS)[number]["id"];
const VIEW_KEY = "prediction-view";

/** The view someone last picked, so every match they open starts there. */
function savedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return VIEWS.find((x) => x.id === v)?.id ?? "positions";
  } catch {
    return "positions";
  }
}

export interface PredictedSide {
  name: string;
  xi: PredictedPlayer[];
  /** Everyone else in the squad. */
  bench: PredictedPlayer[];
}

interface Shared {
  data: LeagueData;
  why: (element: number) => PointsWhy | null;
  shirt: (p: Player) => ReactNode;
  /** Official team news, once it's out. */
  news: (p: Player) => ReactNode;
  kickoff: (iso: string) => string;
  /** The player whose points are being explained. */
  picked: number | null;
  pick: (element: number) => void;
}

/**
 * A predicted match, opened up: the same two XIs three ways (position by
 * position, side by side, on a pitch). Tapping a player in any of them shows
 * where his number comes from, right underneath.
 */
export function PredictedTeams({ home, away, note, ...rest }: { home: PredictedSide; away: PredictedSide; note: string } & Omit<Shared, "picked" | "pick">) {
  const [view, setView] = useState<View>(savedView);
  const [picked, setPicked] = useState<number | null>(null);
  const s: Shared = { ...rest, picked, pick: (el) => setPicked((now) => (now === el ? null : el)) };
  const change = (v: View) => {
    setView(v);
    setPicked(null);
    try {
      localStorage.setItem(VIEW_KEY, v);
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
        {view === "lineups" && <LineupsView home={home} away={away} s={s} />}
        {view === "pitch" && <PitchView home={home} away={away} s={s} />}
      </div>
      <p className="hint pt-note">{note} Tap a player to see why.</p>
      {(home.bench.length > 0 || away.bench.length > 0) && (
        <details className="pt-bench">
          <summary>Bench</summary>
          <Pairs left={home.bench} right={away.bench} s={s} />
        </details>
      )}
    </div>
  );
}

const total = (list: PredictedPlayer[]) => list.reduce((sum, p) => sum + p.points, 0);
const tenth = (n: number) => Math.round(n * 10) / 10;

function at(list: PredictedPlayer[], pos: Position, data: LeagueData): PredictedPlayer[] {
  return list.filter((p) => data.players.get(p.element)?.position === pos);
}

/** One bar per position, widest for the biggest total, with who has the edge. Each opens to show its players. */
function PositionsView({ home, away, s }: { home: PredictedSide; away: PredictedSide; s: Shared }) {
  const [open, setOpen] = useState<Position | null>(null);
  const rows = POSITIONS.map((pos) => {
    const byPoints = (side: PredictedSide) => at(side.xi, pos, s.data).sort((a, b) => b.points - a.points);
    const [left, right] = [byPoints(home), byPoints(away)];
    return { pos, left, right, h: tenth(total(left)), a: tenth(total(right)) };
  });
  const most = Math.max(1, ...rows.flatMap((r) => [r.h, r.a]));
  return (
    <>
      {rows.map(({ pos, left, right, h, a }) => {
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
              <span className={`pt-edge-pts ${gap > 0 ? "ahead" : ""}`}>{h.toFixed(1)}</span>
              <span className="pt-edge-mid">
                <strong>{LABELS[pos]}</strong>
                <span className="muted">{gap === 0 ? "Level" : `${gap > 0 ? home.name : away.name} +${Math.abs(gap).toFixed(1)}`}</span>
              </span>
              <span className={`pt-edge-pts right ${gap < 0 ? "ahead" : ""}`}>{a.toFixed(1)}</span>
              <span className="pt-edge-bars" aria-hidden="true">
                <span>
                  <i className={gap < 0 ? "behind" : undefined} style={{ width: `${(h / most) * 100}%` }} />
                </span>
                <span>
                  <i className={gap > 0 ? "behind" : undefined} style={{ width: `${(a / most) * 100}%` }} />
                </span>
              </span>
            </button>
            {open === pos && <Pairs left={left} right={right} s={s} />}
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
function Pairs({ left, right, s }: { left: PredictedPlayer[]; right: PredictedPlayer[]; s: Shared }) {
  return (
    <div className="pt-pairs">
      {Array.from({ length: Math.max(left.length, right.length) }, (_, i) => (
        <Fragment key={i}>
          <PlayerCell p={left[i]} s={s} />
          <PlayerCell p={right[i]} s={s} />
          {[left[i], right[i]].map((p) => p && p.element === s.picked && <Why key={p.element} element={p.element} s={s} />)}
        </Fragment>
      ))}
    </div>
  );
}

function PlayerCell({ p, s }: { p: PredictedPlayer | undefined; s: Shared }) {
  const player = p && s.data.players.get(p.element);
  if (!p || !player) return <span />;
  const on = s.picked === p.element;
  return (
    <button type="button" className={`pt-player ${on ? "on" : ""}`} aria-expanded={on} onClick={() => s.pick(p.element)}>
      {s.shirt(player)}
      <span className="pt-player-body">
        <span className="lv-row-name">
          {player.name} <InjuryFlag p={player} />
        </span>
        <Opponents why={s.why(p.element)} />
        {s.news(player)}
      </span>
      <span className="lv-row-pts">{p.points.toFixed(1)}</span>
    </button>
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
    const list = at(side.xi, pos, s.data);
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
                className={`pt-token ${picked === p ? "on" : ""}`}
                aria-expanded={picked === p}
                onClick={() => s.pick(p.element)}
              >
                {s.shirt(player)}
                <strong>{p.points.toFixed(1)}</strong>
                <span>{player.name}</span>
              </button>
            );
          })}
        </div>
        {picked && <Why element={picked.element} s={s} />}
      </Fragment>
    );
  };
  return (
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
  );
}

const HOW_HARD = ["", "very easy", "easy", "average", "hard", "very hard"];

/** Where a player's number comes from, as a sum that adds up. */
function Why({ element, s }: { element: number; s: Shared }) {
  const why = s.why(element);
  const p = s.data.players.get(element);
  if (!why || !p) return null;
  const change = (n: number) => <span className={n > 0 ? "pts-pos" : n < 0 ? "pts-neg" : "muted"}>{n > 0 ? "+" : n < 0 ? "−" : ""}{Math.abs(n).toFixed(1)}</span>;
  return (
    <div className="pt-why">
      <p className="pt-why-head">
        <PlayerName id={element} data={s.data} />
        <strong>{why.total.toFixed(1)}</strong>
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
    </div>
  );
}
