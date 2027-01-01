import { useMemo, useState } from "react";
import { lastFinishedEvent, scores } from "../../shared/results";
import { computeStandings } from "../../shared/standings";
import { LIKELY, UNLIKELY, pointsByWeek, pointsHistory, type BandLines, type PointsHistory } from "../../shared/tracker";
import { asOf, seasonOdds, type OddsRow } from "../../shared/odds";
import { Explainer, ManagerSelect, SectionHead, Tag } from "./bits";
import type { LeagueData } from "./data";
import { ShareButton, shareNames } from "./ShareButton";
import { slug, type ShareCard, type ShareTag } from "../../shared/share";
import { ordinal } from "./format";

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
      <TrackerStrip data={data} id={id} />
      <TrackerChart data={data} history={history} id={id} mine={mine} myTeam={myTeam} gw={gw} last={last} onPick={setWeek} />
      <TrackerPanel data={data} history={history} id={id} name={name} gw={gw} last={last} oddsThen={oddsThen} onPick={setWeek} />
      <div className="tracker-share">
        <ShareButton
          what={`${name}'s season tracker`}
          card={() => seasonShareCard({ data, history, id, gw, last, oddsThen, myTeam })}
        />
      </div>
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

function TrackerStrip({ data, id }: { data: LeagueData; id: number }) {
  const mine = scores(data.league).filter((s) => s.entryId === id);
  const pts = mine.reduce((a, s) => a + (s.result === "W" ? 3 : s.result === "D" ? 1 : 0), 0);
  const rank = computeStandings(data.league).find((r) => r.entryId === id)?.rank;
  return (
    <div className="stat-row tracker-strip">
      <div className="stat">
        <span className="stat-value">{pts}</span>
        <span className="stat-label">Points</span>
      </div>
      <div className="stat">
        <span className="stat-value">{rank ? ordinal(rank) : "–"}</span>
        <span className="stat-label">Place</span>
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
    </div>
  );
}

/** Top 3 / mid table / bottom 4 as one green-grey-red bar with the numbers underneath. */
function OutcomeBar({ top, bottom }: { top: number; bottom: number }) {
  const mid = Math.max(0, 1 - top - bottom);
  const parts = [
    { key: "top", label: "Top 3", p: top },
    { key: "mid", label: "Mid table", p: mid },
    { key: "bottom", label: "Bottom 4", p: bottom },
  ];
  return (
    <div className="outcome">
      <div className="outcome-bar" role="img" aria-label={parts.map((x) => `${x.label} ${pctOf(x.p)}`).join(", ")}>
        {parts.map((x) => (
          <span key={x.key} className={`outcome-seg ${x.key}`} style={{ flexGrow: x.p }} />
        ))}
      </div>
      <div className="outcome-legend">
        {parts.map((x) => (
          <span key={x.key} className={`outcome-item ${x.key}`}>
            <span className="outcome-num">{pctOf(x.p)}</span> {x.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Top of the chart's y axis: room for the prize line at the end, or the best real total. */
function chartTop(l: BandLines, stop: number, maxReal: number): number {
  return Math.ceil((Math.max(l.prizeFrom[stop] ?? 0, maxReal) + 6) / 10) * 10;
}

const ZONE_SHARE_TAG: Record<Zone, ShareTag> = {
  prizes: { text: "Prizes", tone: "good" },
  race: { text: "Prize race", tone: "good", outline: true },
  mid: { text: "Mid table", tone: "neutral" },
  danger: { text: "Danger", tone: "bad", outline: true },
  forfeit: { text: "Forfeit zone", tone: "bad" },
};

/** The tracker as a picture for the league chat: what the section shows for this manager and week. */
function seasonShareCard({
  data,
  history,
  id,
  gw,
  last,
  oddsThen,
  myTeam,
}: {
  data: LeagueData;
  history: PointsHistory;
  id: number;
  gw: number;
  last: number;
  oddsThen: OddsRow[];
  myTeam: number | null;
}): ShareCard {
  const names = shareNames(data);
  const name = names.managers.get(id) ?? data.labels.get(id) ?? "";
  const line = pointsByWeek(data.league, id).slice(0, gw + 1);
  const pts = line[gw] ?? 0;
  const rank = computeStandings(data.league, gw).find((r) => r.entryId === id)?.rank;
  const others = [...data.entries.keys()].filter((e) => e !== id).map((e) => pointsByWeek(data.league, e));
  const maxReal = Math.max(...others.map((l) => l.at(-1) ?? 0), pointsByWeek(data.league, id).at(-1) ?? 0);
  const l = history.lines(id);
  const o = oddsThen.find((r) => r.entryId === id);
  const up = top3(o) ?? 0;
  const down = bottom4(o) ?? 0;
  const zone = zoneOf(up, down);
  const own = history.at(id, gw, pts);
  const exact = own.seasons >= history.enough ? own : history.atLeague(gw, pts);
  const exactOwn = exact === own;
  const edges = Array.from({ length: history.stop }, (_, i) => edgesAt(l, i + 1));

  const bars: ShareCard["blocks"][number] = {
    kind: "outcome",
    bars: [
      { title: "Season odds", top: up, bottom: down, main: true },
      ...(exact.seasons > 0
        ? [{ title: `In ${name}'s spot`, top: exact.prizes / exact.seasons, bottom: exact.forfeits / exact.seasons }]
        : []),
    ],
    footnote:
      `Season odds: from the real table${gw === last ? "" : ` after GW${gw}`}. ` +
      (exact.seasons > 0
        ? `In ${name}'s spot: ${exact.seasons.toLocaleString()} made-up seasons ${exactOwn ? "" : "of any manager "}on exactly ${pts} points after GW${gw}.`
        : ""),
  };

  return {
    kicker: names.league,
    title: `${name}'s season`,
    subtitle: `${pts} points after GW${gw}${rank ? ` · ${ordinal(rank)}` : ""}`,
    tag: ZONE_SHARE_TAG[zone],
    blocks: [
      {
        kind: "tracker",
        stop: history.stop,
        height: 135,
        top: chartTop(l, history.stop, maxReal),
        edges,
        line,
        others: others.map((x) => x.slice(0, gw + 1)),
        gw,
        mine: id === myTeam,
      },
      bars,
    ],
    caption: `${name}: ${pts} points after GW${gw}. Season odds: top 3 ${pctOf(up)}, bottom 4 ${pctOf(down)}.`,
    file: `season-${slug(name)}-gw${gw}`,
  };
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
  const top = chartTop(bandLines, stop, maxReal);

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
  // The roomiest band picks its spot first; the rest keep clear of the names already down.
  const need = (top / (H - pad.t - pad.b)) * 16;
  const spots = BANDS.map((b, zone) => ({
    ...b,
    spots: Array.from({ length: Math.max(0, stop - 7) }, (_, i) => i + 4)
      .map((e) => {
        const near = [-3, 0, 3].map((d) => bandRange(zone, e - 1 + d));
        const [lo, hi] = bandRange(zone, e - 1);
        return { e, room: Math.min(...near.map(([l, h]) => h - l)), mid: (lo + hi) / 2 };
      })
      .filter((s) => s.room >= need)
      .sort((p, q) => q.room - p.room || q.e - p.e),
  })).sort((p, q) => (q.spots[0]?.room ?? 0) - (p.spots[0]?.room ?? 0));
  const labels: { zone: Zone; e: number; mid: number }[] = [];
  for (const b of spots) {
    const clear = b.spots.find((s) => labels.every((l) => Math.abs(y(l.mid) - y(s.mid)) > 14 || Math.abs(x(l.e) - x(s.e)) > 76));
    if (clear) labels.push({ zone: b.zone, e: clear.e, mid: clear.mid });
  }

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
        {labels.map((l) => (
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
  // Their exact spot: made-up seasons where they had this many points after this week.
  const own = history.at(id, gw, pts);
  const exact = own.seasons >= history.enough ? own : history.atLeague(gw, pts);
  const exactOwn = exact === own;
  // Highest total first. Skip totals nobody could have yet (3 points a week).
  const most = 3 * gw;
  const targets: { key: string; pts: number; zone: Zone; text: string }[] = [
    prize !== null && prize <= most && { key: "prize", pts: prize, zone: "prizes" as Zone, text: `${prize}+ points` },
    race !== null && race > 0 && race <= most && { key: "race", pts: race, zone: "race" as Zone, text: `${race}+ points` },
    clear !== null && clear <= most && { key: "clear", pts: clear, zone: "mid" as Zone, text: `${clear}+ points` },
    forfeit !== null && {
      key: "forfeit",
      pts: forfeit,
      zone: "forfeit" as Zone,
      text: forfeit === 0 ? "0 points" : `${forfeit} or fewer`,
    },
  ]
    .filter((f): f is { key: string; pts: number; zone: Zone; text: string } => !!f)
    .sort((a, b) => b.pts - a.pts);
  const TARGET_WORDS: Record<string, string> = {
    prize: "top three 9 times in 10",
    race: "in the prize race",
    clear: "clear of the forfeits",
    forfeit: "bottom four 9 times in 10",
  };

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
        <div className="tracker-block main">
          <div className="tracker-block-head">
            <span className="strong">Season odds</span>
            <span className="hint">{gw === last ? "the ones to go by" : `as they stood after GW${gw}`}</span>
          </div>
          <p className="hint">
            From the real table{gw === last ? "" : ` after GW${gw}`} and everyone's remaining fixtures.
          </p>
          <OutcomeBar top={up} bottom={down} />
        </div>
      )}
      {exact.seasons > 0 && (
        <div className="tracker-block">
          <div className="tracker-block-head">
            <span className="strong">In {name}'s spot</span>
            <span className="hint">how a total like this usually ends</span>
          </div>
          <p className="hint">
            {exact.seasons.toLocaleString()} made-up seasons {exactOwn ? `where ${name} had` : "of any manager on"} exactly{" "}
            {pts} points after GW{gw}. They ignore the real table, so they can differ from the odds.
          </p>
          <OutcomeBar top={exact.prizes / exact.seasons} bottom={exact.forfeits / exact.seasons} />
        </div>
      )}
      {targets.length > 0 && (
        <div className="tracker-block">
          <div className="tracker-block-head">
            <span className="strong">Points targets after GW{gw}</span>
          </div>
          <ul className="plain tracker-targets">
            {targets.map((t) => (
              <li key={t.key}>
                <Tag tone={ZONE_TONE[t.zone]}>{t.text}</Tag> {TARGET_WORDS[t.key]}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
