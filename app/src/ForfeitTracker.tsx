import { useMemo, useState } from "react";
import { lastFinishedEvent, scores } from "../../shared/results";
import { computeStandings } from "../../shared/standings";
import { pointsByWeek, pointsHistory, type PointsHistory } from "../../shared/tracker";
import type { OddsRow } from "../../shared/odds";
import { Explainer, ManagerSelect, SectionHead, Tag } from "./bits";
import type { LeagueData } from "./data";

type Zone = "safe" | "danger" | "forfeit";

function zoneOf(h: PointsHistory, event: number, pts: number): Zone {
  const safe = h.safeFrom[event];
  const doomed = h.doomedAt[event];
  if (safe !== null && pts >= safe) return "safe";
  if (doomed !== null && pts <= doomed) return "forfeit";
  return "danger";
}

const ZONE_WORDS: Record<Zone, string> = { safe: "Safe", danger: "Danger", forfeit: "Forfeit zone" };
const ZONE_TONE: Record<Zone, "good" | "warn" | "bad"> = { safe: "good", danger: "warn", forfeit: "bad" };

const pctOf = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "–");

/**
 * League points week by week against bands from thousands of made-up seasons:
 * safe, danger, and the forfeit zone. Pick a manager and step through the weeks.
 */
export function ForfeitTracker({ data, myTeam, odds }: { data: LeagueData; myTeam: number | null; odds: OddsRow[] }) {
  const history = useMemo(() => pointsHistory(data.league), [data.league]);
  const last = lastFinishedEvent(data.league);
  const bottom = useMemo(() => computeStandings(data.league).at(-1)?.entryId ?? null, [data.league]);
  const [picked, setPicked] = useState<number | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  const id = picked ?? myTeam ?? bottom;
  if (id === null || last < 1) return null;

  const gw = Math.min(week ?? last, last);
  const name = data.labels.get(id) ?? "";
  const mine = id === myTeam;

  return (
    <section>
      <SectionHead title="Forfeit tracker">
        <ManagerSelect data={data} value={id} onChange={(v) => setPicked(v)} label="Manager" />
      </SectionHead>
      <TrackerStrip data={data} id={id} odds={odds} />
      <TrackerChart data={data} history={history} id={id} mine={mine} myTeam={myTeam} gw={gw} last={last} onPick={setWeek} />
      <TrackerPanel data={data} history={history} id={id} name={name} gw={gw} last={last} onPick={setWeek} />
      <Explainer>
        <p>
          We only have one season of our own, so the bands come from playing a whole season like ours{" "}
          {history.runs.toLocaleString()} times, on our real fixture list, with managers as far apart in quality as ours
          are. That gives over {(history.runs * data.entries.size).toLocaleString()} made-up manager-seasons to compare
          with.
        </p>
        <p>
          <strong>Safe</strong> means fewer than 1 in 10 managers on those points ended in the bottom four.{" "}
          <strong>Forfeit zone</strong> means more than 9 in 10 did. <strong>Danger</strong> is everything in between.
        </p>
        <p>
          This only looks at league points. The Bottom 4 odds above also know who's left to play and how strong each squad
          looks now, so the two numbers can differ.
        </p>
      </Explainer>
    </section>
  );
}

function TrackerStrip({ data, id, odds }: { data: LeagueData; id: number; odds: OddsRow[] }) {
  const mine = scores(data.league).filter((s) => s.entryId === id);
  const pts = mine.reduce((a, s) => a + (s.result === "W" ? 3 : s.result === "D" ? 1 : 0), 0);
  const o = odds.find((r) => r.entryId === id);
  const b4 = o ? o.places.slice(-4).reduce((a, b) => a + b, 0) : null;
  return (
    <div className="stat-row tracker-strip">
      <div className="stat">
        <span className="stat-value">{pts}</span>
        <span className="stat-label">Points</span>
      </div>
      <div className="stat">
        <span className="stat-value">{mine.length ? (pts / mine.length).toFixed(2) : "–"}</span>
        <span className="stat-label">Per GW</span>
      </div>
      <div className="stat">
        <span className="stat-value form">
          {mine.slice(-5).map((s) => (
            <span key={s.event} className={`chip ${s.result}`} title={`GW${s.event}`}>
              {s.result}
            </span>
          ))}
        </span>
        <span className="stat-label">Last five</span>
      </div>
      <div className="stat">
        <span className="stat-value">{b4 === null ? "–" : `${Math.round(b4 * 100)}%`}</span>
        <span className="stat-label">Bottom 4 odds</span>
      </div>
    </div>
  );
}

function TrackerChart({
  data,
  history,
  id,
  mine,
  myTeam,
  gw,
  last,
  onPick,
}: {
  data: LeagueData;
  history: PointsHistory;
  id: number;
  mine: boolean;
  myTeam: number | null;
  gw: number;
  last: number;
  onPick: (gw: number) => void;
}) {
  const stop = history.stop;
  const lines = useMemo(
    () => new Map([...data.entries.keys()].map((e) => [e, pointsByWeek(data.league, e)])),
    [data.entries, data.league],
  );
  const maxReal = Math.max(...[...lines.values()].map((l) => l.at(-1) ?? 0));
  const top = Math.ceil((Math.max(history.safeFrom[stop] ?? 0, maxReal) + 6) / 10) * 10;

  const W = 360;
  const H = 240;
  const pad = { l: 24, r: 6, t: 6, b: 20 };
  const x = (e: number) => pad.l + (e / stop) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - Math.max(0, Math.min(top, p)) / top) * (H - pad.t - pad.b);
  const bottomY = y(0);
  const step = (x(1) - x(0)) / 2;

  // Band edges as steps centred on each gameweek.
  const firstSafe = history.safeFrom.findIndex((v) => v !== null);
  const firstDoom = history.doomedAt.findIndex((v) => v !== null);
  const band = (from: number, value: (e: number) => number, edge: number) => {
    if (from < 1) return { area: "", line: "" };
    let line = "";
    for (let e = from; e <= stop; e++) {
      const x0 = Math.max(pad.l, x(e) - step);
      const x1 = Math.min(W - pad.r, x(e) + step);
      line += `${e === from ? "M" : "L"}${x0.toFixed(1)},${y(value(e)).toFixed(1)} L${x1.toFixed(1)},${y(value(e)).toFixed(1)} `;
    }
    const start = Math.max(pad.l, x(from) - step);
    return { area: `${line} L${(W - pad.r).toFixed(1)},${edge} L${start.toFixed(1)},${edge} Z`, line };
  };
  const safe = band(firstSafe, (e) => history.safeFrom[e]! - 0.5, pad.t);
  const doom = band(firstDoom, (e) => history.doomedAt[e]! + 0.5, bottomY);
  const path = (l: number[]) => l.map((p, e) => `${e === 0 ? "M" : "L"}${x(e).toFixed(1)},${y(p).toFixed(1)}`).join(" ");

  // Band labels, placed where each band is roomy.
  const at = (f: number) => Math.round(stop * f);
  const sLab = at(0.2);
  const dLab = at(0.55);
  const fLab = at(0.8);
  const labelY = {
    safe: ((history.safeFrom[sLab] ?? 0) + top) / 2,
    danger: ((history.safeFrom[dLab] ?? top) + (history.doomedAt[dLab] ?? 0)) / 2,
    forfeit: (history.doomedAt[fLab] ?? 0) / 2,
  };

  const sel = lines.get(id) ?? [0];
  const selClass = mine ? "s1" : "s2";
  const ticks = [0, top / 2, top];

  return (
    <div className="card chart-card">
      <svg viewBox={`0 0 ${W} ${H}`} className="tracker-chart" role="img" aria-label="League points each gameweek, against safe, danger and forfeit bands">
        <rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={bottomY - pad.t} className="band-danger" />
        <path d={safe.area} className="band-safe" />
        <path d={doom.area} className="band-forfeit" />
        <path d={safe.line} className="edge-safe" />
        <path d={doom.line} className="edge-forfeit" />
        {ticks.map((t) => (
          <text key={t} x={pad.l - 4} y={y(t) + 3} className="axis" textAnchor="end">
            {t}
          </text>
        ))}
        {[1, at(0.25), at(0.5), at(0.75), stop].map((e) => (
          <text key={e} x={x(e)} y={H - 6} className="axis" textAnchor="middle">
            {e === 1 ? "GW1" : e}
          </text>
        ))}
        {history.safeFrom[sLab] !== null && (
          <text x={x(sLab)} y={y(labelY.safe)} className="band-label safe" textAnchor="middle">
            Safe
          </text>
        )}
        <text x={x(dLab)} y={y(labelY.danger) + 4} className="band-label danger" textAnchor="middle">
          Danger
        </text>
        {history.doomedAt[fLab] !== null && (
          <text x={x(fLab)} y={y(labelY.forfeit) + 4} className="band-label forfeit" textAnchor="middle">
            Forfeit zone
          </text>
        )}
        {[...lines].filter(([e]) => e !== id && e !== myTeam).map(([e, l]) => (
          <path key={e} d={path(l)} className="line-other" />
        ))}
        {myTeam !== null && myTeam !== id && lines.has(myTeam) && <path d={path(lines.get(myTeam)!)} className="line-me" />}
        <line x1={x(gw)} x2={x(gw)} y1={pad.t} y2={bottomY} className="gw-marker" />
        <path d={path(sel)} className={`line-sel ${selClass}`} />
        {sel.map((p, e) =>
          e === 0 ? null : (
            <circle key={e} cx={x(e)} cy={y(p)} r={e === gw ? 5 : 2.5} className={`dot ${selClass}${e === gw ? " now" : ""}`} />
          ),
        )}
        {Array.from({ length: last }, (_, i) => i + 1).map((e) => (
          <rect
            key={e}
            x={x(e) - step}
            y={pad.t}
            width={step * 2}
            height={bottomY - pad.t}
            className="hit"
            onClick={() => onPick(e)}
          >
            <title>
              GW{e}: {sel[e]} points
            </title>
          </rect>
        ))}
      </svg>
      <p className="hint chart-note">Tap a gameweek to look back. Grey lines are everyone else.</p>
    </div>
  );
}

function TrackerPanel({
  data,
  history,
  id,
  name,
  gw,
  last,
  onPick,
}: {
  data: LeagueData;
  history: PointsHistory;
  id: number;
  name: string;
  gw: number;
  last: number;
  onPick: (gw: number) => void;
}) {
  const pts = pointsByWeek(data.league, id)[gw] ?? 0;
  const match = scores(data.league, gw, gw).find((s) => s.entryId === id);
  const zone = zoneOf(history, gw, pts);
  const here = history.at(gw, pts);
  const safe = history.safeFrom[gw];
  const doomed = history.doomedAt[gw];
  const opp = match ? data.labels.get(match.opponent) : null;
  const verb = match ? (match.result === "W" ? "Beat" : match.result === "L" ? "Lost to" : "Drew with") : null;

  return (
    <div className="card tracker-panel">
      <div className="tracker-head">
        <button type="button" className="gw-step" aria-label="Previous gameweek" disabled={gw <= 1} onClick={() => onPick(gw - 1)}>
          ‹
        </button>
        <div>
          <div className="strong">Gameweek {gw}</div>
          {match && (
            <div className="hint">
              {verb} {opp} {match.score}–{match.against}
            </div>
          )}
        </div>
        <button type="button" className="gw-step" aria-label="Next gameweek" disabled={gw >= last} onClick={() => onPick(gw + 1)}>
          ›
        </button>
      </div>
      <p>
        {name}: <strong>{pts} points</strong> after GW{gw} <Tag tone={ZONE_TONE[zone]}>{ZONE_WORDS[zone]}</Tag>
      </p>
      <ul className="plain tracker-facts">
        {here.seasons > 0 && (
          <li>
            Of {here.seasons.toLocaleString()} made-up managers on {pts} points after GW{gw},{" "}
            <strong>{pctOf(here.forfeits, here.seasons)}</strong> finished in the bottom four.
          </li>
        )}
        {safe !== null && <li>On {safe} points or more, fewer than 1 in 10 did.</li>}
        {doomed !== null && <li>On {doomed} or fewer, more than 9 in 10 did.</li>}
        {safe === null && doomed === null && <li>Too early to call: every total still has a real chance either way.</li>}
      </ul>
    </div>
  );
}
