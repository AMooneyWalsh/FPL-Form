import { useMemo, useState } from "react";
import { lastFinishedEvent, scores } from "../../shared/results";
import { computeStandings } from "../../shared/standings";
import { LIKELY, UNLIKELY, pointsByWeek, pointsHistory, type BandLines, type PointsHistory } from "../../shared/tracker";
import { asOf, seasonOdds, type OddsRow } from "../../shared/odds";
import { Explainer, ManagerSelect, SectionHead, StatTile, Tag } from "./bits";
import type { LeagueData } from "./data";

type Zone = "prizes" | "race" | "mid" | "danger" | "forfeit";

const ZONE_WORDS: Record<Zone, string> = {
  prizes: "Prizes",
  race: "Prize race",
  mid: "Mid table",
  danger: "Danger",
  forfeit: "Forfeit zone",
};
const ZONE_TONE: Record<Zone, "good" | "neutral" | "warn" | "bad"> = {
  prizes: "good",
  race: "good",
  mid: "neutral",
  danger: "warn",
  forfeit: "bad",
};

const top3 = (o: OddsRow | undefined) => (o ? o.places.slice(0, 3).reduce((a, b) => a + b, 0) : null);
const bottom4 = (o: OddsRow | undefined) => (o ? o.places.slice(-4).reduce((a, b) => a + b, 0) : null);
const pctOf = (p: number) => (p < 0.005 ? "<1%" : p > 0.995 ? ">99%" : `${Math.round(p * 100)}%`);

/**
 * Same lines as the bands, applied to the odds people see (rounded, so "10%"
 * is never called unlikely). When both ends are live, the likelier one wins.
 */
function zoneOf(prize: number, forfeit: number): Zone {
  const up = Math.round(prize * 100) / 100;
  const down = Math.round(forfeit * 100) / 100;
  if (down > LIKELY) return "forfeit";
  if (up > LIKELY) return "prizes";
  const inRace = up >= UNLIKELY;
  const inDanger = down >= UNLIKELY;
  if (inRace && inDanger) return up >= down ? "race" : "danger";
  if (inRace) return "race";
  if (inDanger) return "danger";
  return "mid";
}

/**
 * League points week by week against bands from thousands of made-up seasons:
 * prizes, prize race, mid table, danger and the forfeit zone. Pick a manager
 * and step through the weeks.
 */
export function SeasonTracker({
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
      <SectionHead title="Season tracker">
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
          squad needs more points than a strong one.
        </p>
        <p>
          From the top: <strong>Prizes</strong> means more than 9 in 10 of {name}'s made-up seasons on that many points or
          more finished in the top three. <strong>Prize race</strong> means at least 1 in 10 did.{" "}
          <strong>Mid table</strong> means fewer than 1 in 10 ended with a prize or a forfeit. <strong>Danger</strong>{" "}
          means at least 1 in 10 ended in the bottom four, and the <strong>Forfeit zone</strong> (that many points or
          fewer) more than 9 in 10. Early in the season the prize race and danger overlap, because almost anything can
          still happen.
        </p>
        <p>
          Every made-up season plays our real fixture list, so each manager meets the opponents they really face, at
          those opponents' levels. The "exactly this many points" figures compare with every made-up season where they
          had the same total after the same week. The Top 3 and Bottom 4 odds go further: they also know where everyone
          else stands right now, so the two can differ. Looking back uses today's squads, since we don't keep old ones.
        </p>
      </Explainer>
    </section>
  );
}

function TrackerStrip({ data, id, odds }: { data: LeagueData; id: number; odds: OddsRow[] }) {
  const mine = scores(data.league).filter((s) => s.entryId === id);
  const pts = mine.reduce((a, s) => a + (s.result === "W" ? 3 : s.result === "D" ? 1 : 0), 0);
  const o = odds.find((r) => r.entryId === id);
  const up = top3(o);
  const down = bottom4(o);
  return (
    <div className="stat-row tracker-strip">
      <div className="stat">
        <span className="stat-value">{pts}</span>
        <span className="stat-label">Points</span>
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
        <span className="stat-value">{up === null ? "–" : pctOf(up)}</span>
        <span className="stat-label">Top 3 odds</span>
      </div>
      <div className="stat">
        <span className="stat-value">{down === null ? "–" : pctOf(down)}</span>
        <span className="stat-label">Bottom 4 odds</span>
      </div>
    </div>
  );
}

/**
 * The four lines between the five bands for one week, in league points.
 * Where the prize race and danger overlap (early season), they meet halfway
 * and mid table disappears.
 */
function edgesAt(l: BandLines, e: number): [number, number, number, number] {
  const f = l.forfeitUpTo[e];
  const c = l.clearFrom[e];
  const r = l.raceFrom[e];
  const p = l.prizeFrom[e];
  const b1 = f === null ? -Infinity : f + 0.5;
  let b2 = c === null ? Infinity : c - 0.5;
  let b3 = r === null ? Infinity : r - 0.5;
  if (b3 < b2) {
    const meet = Number.isFinite(b2) ? (b2 + b3) / 2 : b3;
    b2 = meet;
    b3 = meet;
  }
  b2 = Math.max(b2, b1);
  b3 = Math.max(b3, b2);
  const b4 = Math.max(p === null ? Infinity : p - 0.5, b3);
  return [b1, b2, b3, b4];
}

const BANDS: { zone: Zone; cls: string }[] = [
  { zone: "prizes", cls: "band-prizes" },
  { zone: "race", cls: "band-race" },
  { zone: "mid", cls: "band-mid" },
  { zone: "danger", cls: "band-danger" },
  { zone: "forfeit", cls: "band-forfeit" },
];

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
  const bandLines = history.lines(id);
  const lines = useMemo(
    () => new Map([...data.entries.keys()].map((e) => [e, pointsByWeek(data.league, e)])),
    [data.entries, data.league],
  );
  const maxReal = Math.max(...[...lines.values()].map((l) => l.at(-1) ?? 0));
  const top = Math.ceil((Math.max(bandLines.prizeFrom[stop] ?? 0, maxReal) + 6) / 10) * 10;

  const W = 360;
  const H = 260;
  const pad = { l: 24, r: 6, t: 6, b: 20 };
  const x = (e: number) => pad.l + (e / stop) * (W - pad.l - pad.r);
  const clampPts = (p: number) => Math.max(0, Math.min(top, p));
  const y = (p: number) => pad.t + (1 - clampPts(p) / top) * (H - pad.t - pad.b);
  const bottomY = y(0);
  const step = (x(1) - x(0)) / 2;
  const weeks = Array.from({ length: stop }, (_, i) => i + 1);
  const edges = weeks.map((e) => edgesAt(bandLines, e));

  // Each band is painted as "everything below its upper edge", top band first,
  // so the next one down covers the rest.
  const below = (k: number) => {
    let d = "";
    weeks.forEach((e, i) => {
      const x0 = e === 1 ? pad.l : x(e) - step;
      const x1 = e === stop ? W - pad.r : x(e) + step;
      const yy = y(edges[i][k]).toFixed(1);
      d += `${i === 0 ? "M" : "L"}${x0.toFixed(1)},${yy} L${x1.toFixed(1)},${yy} `;
    });
    return { area: `${d}L${(W - pad.r).toFixed(1)},${bottomY} L${pad.l},${bottomY} Z`, line: d };
  };
  const layers = [0, 1, 2, 3].map((k) => below(3 - k)); // race, mid, danger, forfeit
  const path = (l: number[]) => l.map((p, e) => `${e === 0 ? "M" : "L"}${x(e).toFixed(1)},${y(p).toFixed(1)}`).join(" ");

  // Labels: each band's name where it's thickest over a few weeks, if it fits.
  const bandRange = (zone: number, i: number): [number, number] => {
    const [b1, b2, b3, b4] = edges[i].map(clampPts);
    return [
      [b4, top],
      [b3, b4],
      [b2, b3],
      [b1, b2],
      [0, b1],
    ][zone] as [number, number];
  };
  const labels = BANDS.map((b, zone) => {
    let best = { e: 0, room: 0, mid: 0 };
    for (let e = 4; e <= stop - 4; e++) {
      const near = [-3, 0, 3].map((d) => bandRange(zone, e - 1 + d));
      const room = Math.min(...near.map(([lo, hi]) => hi - lo));
      if (room >= best.room) {
        const [lo, hi] = bandRange(zone, e - 1);
        best = { e, room, mid: (lo + hi) / 2 };
      }
    }
    return { ...b, ...best, show: best.room >= (top / (H - pad.t - pad.b)) * 16 };
  });

  const sel = lines.get(id) ?? [0];
  const selClass = mine ? "s1" : "s2";
  const ticks = [0, top / 2, top];

  return (
    <div className="card chart-card">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="tracker-chart"
        role="img"
        aria-label="League points each gameweek, against prize, mid table, danger and forfeit bands"
      >
        <rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={bottomY - pad.t} className="band-prizes" />
        {layers.map((l, k) => (
          <path key={k} d={l.area} className={BANDS[k + 1].cls} />
        ))}
        <path d={layers[0].line} className="edge-prizes" />
        <path d={layers[3].line} className="edge-forfeit" />
        {ticks.map((t) => (
          <text key={t} x={pad.l - 4} y={y(t) + 3} className="axis" textAnchor="end">
            {t}
          </text>
        ))}
        {[1, Math.round(stop / 4), Math.round(stop / 2), Math.round((3 * stop) / 4), stop].map((e) => (
          <text key={e} x={x(e)} y={H - 6} className="axis" textAnchor="middle">
            {e === 1 ? "GW1" : e}
          </text>
        ))}
        {labels
          .filter((l) => l.show)
          .map((l) => (
            <text key={l.zone} x={x(l.e)} y={y(l.mid) + 4} className={`band-label ${l.zone}`} textAnchor="middle">
              {ZONE_WORDS[l.zone]}
            </text>
          ))}
        {[...lines]
          .filter(([e]) => e !== id && e !== myTeam)
          .map(([e, l]) => (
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
  const o = oddsThen.find((r) => r.entryId === id);
  const up = top3(o);
  const down = bottom4(o);
  const zone = up === null || down === null ? null : zoneOf(up, down);
  const l = history.lines(id);
  const prize = l.prizeFrom[gw];
  const race = l.raceFrom[gw];
  const clear = l.clearFrom[gw];
  const forfeit = l.forfeitUpTo[gw];
  const opp = match ? data.labels.get(match.opponent) : null;
  const verb = match ? (match.result === "W" ? "Beat" : match.result === "L" ? "Lost to" : "Drew with") : null;
  const when = gw === last ? "now" : `after GW${gw}`;
  // Their exact spot: made-up seasons where they had this many points after this week.
  const own = history.at(id, gw, pts);
  const exact = own.seasons >= history.enough ? own : history.atLeague(gw, pts);
  const exactOwn = exact === own;
  // Highest total first. Skip totals nobody could have yet (3 points a week).
  const most = 3 * gw;
  const facts = [
    prize !== null && prize <= most && { key: "prize", pts: prize, text: `${prize}+ points: top three more than 9 times in 10` },
    race !== null &&
      race <= most && {
        key: "race",
        pts: race,
        text: race > 0 ? `${race}+ points: top three at least 1 time in 10` : "Any total: top three still at least 1 time in 10",
      },
    clear !== null && clear <= most && { key: "clear", pts: clear, text: `${clear}+ points: bottom four fewer than 1 time in 10` },
    forfeit !== null && {
      key: "forfeit",
      pts: forfeit,
      text: forfeit === 0 ? "No points: bottom four more than 9 times in 10" : `${forfeit} or fewer: bottom four more than 9 times in 10`,
    },
  ]
    .filter((f): f is { key: string; pts: number; text: string } => !!f)
    .sort((a, b) => b.pts - a.pts);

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
      {up !== null && down !== null && (
        <p className="tracker-odds">
          Top 3 odds {when}: <strong>{pctOf(up)}</strong> · Bottom 4: <strong>{pctOf(down)}</strong>
        </p>
      )}
      {exact.seasons > 0 && (
        <div className="tracker-exact">
          <p>
            {exactOwn ? `${name}'s made-up seasons` : `Made-up seasons for all managers (too few of ${name}'s own)`} on exactly{" "}
            <strong>{pts} points after GW{gw}</strong> ({exact.seasons.toLocaleString()}):
          </p>
          <div className="stat-row">
            <StatTile label="Top 3" value={pctOf(exact.prizes / exact.seasons)} />
            <StatTile label="Mid table" value={pctOf(1 - (exact.prizes + exact.forfeits) / exact.seasons)} />
            <StatTile label="Bottom 4" value={pctOf(exact.forfeits / exact.seasons)} />
          </div>
        </div>
      )}
      <p className="hint">Where the lines sit after GW{gw}:</p>
      <ul className="plain tracker-facts">
        {facts.map((f) => (
          <li key={f.key}>{f.text}</li>
        ))}
      </ul>
    </div>
  );
}
