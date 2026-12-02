import { useMemo, useState } from "react";
import { lastFinishedEvent, scores } from "../../shared/results";
import { computeStandings } from "../../shared/standings";
import { DOOMED, SAFE, pointsByWeek, pointsHistory, type PointsHistory } from "../../shared/tracker";
import { asOf, seasonOdds, type OddsRow } from "../../shared/odds";
import { Explainer, ManagerSelect, SectionHead, Tag } from "./bits";
import type { LeagueData } from "./data";

type Zone = "safe" | "danger" | "forfeit";

/** Same lines as the bands: under 1 in 10 is safe, over 9 in 10 is the forfeit zone. */
function zoneOf(p: number): Zone {
  // Decided on the percentage people see, so "10%" is never called safe.
  const shown = Math.round(p * 100) / 100;
  if (shown < SAFE) return "safe";
  if (shown > DOOMED) return "forfeit";
  return "danger";
}

const bottom4 = (o: OddsRow | undefined) => (o ? o.places.slice(-4).reduce((a, b) => a + b, 0) : null);

const ZONE_WORDS: Record<Zone, string> = { safe: "Safe", danger: "Danger", forfeit: "Forfeit zone" };
const ZONE_TONE: Record<Zone, "good" | "warn" | "bad"> = { safe: "good", danger: "warn", forfeit: "bad" };

const pctOf = (p: number) => (p < 0.005 ? "<1%" : p > 0.995 ? ">99%" : `${Math.round(p * 100)}%`);

/**
 * League points week by week against bands from thousands of made-up seasons:
 * safe, danger, and the forfeit zone. Pick a manager and step through the weeks.
 */
export function ForfeitTracker({
  data,
  myTeam,
  odds,
  strength,
}: {
  data: LeagueData;
  myTeam: number | null;
  odds: OddsRow[];
  strength: Map<number, number>;
}) {
  const history = useMemo(() => pointsHistory(data.league, { strength }), [data.league, strength]);
  const last = lastFinishedEvent(data.league);
  const bottom = useMemo(() => computeStandings(data.league).at(-1)?.entryId ?? null, [data.league]);
  const [picked, setPicked] = useState<number | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  const id = picked ?? myTeam ?? bottom;
  const gw = Math.max(1, Math.min(week ?? last, last));
  // The odds as they stood after the chosen week (today's squads, results up to then).
  const oddsThen = useMemo(
    () => (gw === last ? odds : seasonOdds(asOf(data.league, gw), { strength, runs: 4000 })),
    [gw, last, odds, data.league, strength],
  );
  if (id === null || last < 1) return null;
  const name = data.labels.get(id) ?? "";
  const mine = id === myTeam;

  return (
    <section>
      <SectionHead title="Forfeit tracker">
        <ManagerSelect data={data} value={id} onChange={(v) => setPicked(v)} label="Manager" />
      </SectionHead>
      <TrackerStrip data={data} id={id} odds={odds} />
      <TrackerChart data={data} history={history} id={id} mine={mine} myTeam={myTeam} gw={gw} last={last} onPick={setWeek} />
      <TrackerPanel data={data} history={history} id={id} name={name} gw={gw} last={last} oddsThen={oddsThen} onPick={setWeek} />
      <Explainer>
        <p>
          We only have one season of our own, so we make up a history: this season replayed from gameweek 1,{" "}
          {history.runs.toLocaleString()} times, on our real fixture list. Each manager plays at the level the odds expect
          of them (their scores so far plus how strong their squad looks now), so the bands are drawn for them: a weak
          squad needs more points to be safe than a strong one.
        </p>
        <p>
          <strong>Safe</strong> means fewer than 1 in 10 of {name}'s made-up seasons from that points total ended in the
          bottom four. <strong>Forfeit zone</strong> means more than 9 in 10 did. <strong>Danger</strong> is everything
          in between.
        </p>
        <p>
          The percentage under the chart is the same Bottom 4 odds as the rest of this page, worked out as things stood
          after that gameweek. Looking back uses today's squads, since we don't keep old ones.
        </p>
      </Explainer>
    </section>
  );
}

function TrackerStrip({ data, id, odds }: { data: LeagueData; id: number; odds: OddsRow[] }) {
  const mine = scores(data.league).filter((s) => s.entryId === id);
  const pts = mine.reduce((a, s) => a + (s.result === "W" ? 3 : s.result === "D" ? 1 : 0), 0);
  const o = odds.find((r) => r.entryId === id);
  const b4 = bottom4(o);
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
  const safeFrom = history.safeFrom(id);
  const doomedAt = history.doomedAt(id);
  const lines = useMemo(
    () => new Map([...data.entries.keys()].map((e) => [e, pointsByWeek(data.league, e)])),
    [data.entries, data.league],
  );
  const maxReal = Math.max(...[...lines.values()].map((l) => l.at(-1) ?? 0));
  const top = Math.ceil((Math.max(safeFrom[stop] ?? 0, maxReal) + 6) / 10) * 10;

  const W = 360;
  const H = 240;
  const pad = { l: 24, r: 6, t: 6, b: 20 };
  const x = (e: number) => pad.l + (e / stop) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - Math.max(0, Math.min(top, p)) / top) * (H - pad.t - pad.b);
  const bottomY = y(0);
  const step = (x(1) - x(0)) / 2;

  // Band edges as steps centred on each gameweek.
  const firstSafe = safeFrom.findIndex((v) => v !== null);
  const firstDoom = doomedAt.findIndex((v) => v !== null);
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
  const safe = band(firstSafe, (e) => safeFrom[e]! - 0.5, pad.t);
  const doom = band(firstDoom, (e) => doomedAt[e]! + 0.5, bottomY);
  const path = (l: number[]) => l.map((p, e) => `${e === 0 ? "M" : "L"}${x(e).toFixed(1)},${y(p).toFixed(1)}`).join(" ");

  // Band labels, placed where each band is roomy.
  const at = (f: number) => Math.round(stop * f);
  const sLab = at(0.2);
  const dLab = at(0.55);
  const fLab = at(0.8);
  const labelY = {
    safe: ((safeFrom[sLab] ?? 0) + top) / 2,
    danger: ((safeFrom[dLab] ?? top) + (doomedAt[dLab] ?? 0)) / 2,
    forfeit: (doomedAt[fLab] ?? 0) / 2,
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
        {safeFrom[sLab] !== null && (
          <text x={x(sLab)} y={y(labelY.safe)} className="band-label safe" textAnchor="middle">
            Safe
          </text>
        )}
        <text x={x(dLab)} y={y(labelY.danger) + 4} className="band-label danger" textAnchor="middle">
          Danger
        </text>
        {doomedAt[fLab] !== null && (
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
  oddsThen,
  onPick,
}: {
  data: LeagueData;
  history: PointsHistory;
  id: number;
  name: string;
  gw: number;
  last: number;
  oddsThen: OddsRow[];
  onPick: (gw: number) => void;
}) {
  const pts = pointsByWeek(data.league, id)[gw] ?? 0;
  const match = scores(data.league, gw, gw).find((s) => s.entryId === id);
  const p = bottom4(oddsThen.find((o) => o.entryId === id));
  const zone = p === null ? null : zoneOf(p);
  const safe = history.safeFrom(id)[gw];
  const doomed = history.doomedAt(id)[gw];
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
        {name}: <strong>{pts} points</strong> after GW{gw}
        {zone && (
          <>
            {" "}
            <Tag tone={ZONE_TONE[zone]}>{ZONE_WORDS[zone]}</Tag>
          </>
        )}
      </p>
      <ul className="plain tracker-facts">
        {p !== null && (
          <li>
            Bottom 4 odds {gw === last ? "now" : `after GW${gw}`}: <strong>{pctOf(p)}</strong>
          </li>
        )}
        {safe !== null && (
          <li>
            In {name}'s made-up seasons, {safe}+ points after GW{gw} ended in the bottom four fewer than 1 in 10 times.
          </li>
        )}
        {doomed !== null && (
          <li>
            {safe === null
              ? `In ${name}'s made-up seasons, ${doomed} or fewer points after GW${gw} ended in the bottom four more than 9 in 10 times.`
              : `${doomed} or fewer ended there more than 9 in 10 times.`}
          </li>
        )}
        {safe === null && doomed === null && <li>Too early to call: every total still has a real chance either way.</li>}
      </ul>
    </div>
  );
}
