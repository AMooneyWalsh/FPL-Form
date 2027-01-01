import { useMemo, useState } from "react";
import { positionsByGameweek, positionSummary, scores } from "../../shared/results";
import { computeStandings } from "../../shared/standings";
import { GameweekPicker, ManagerSelect, SectionHead, StatTile } from "./bits";
import type { LeagueData } from "./data";
import { ordinal } from "./format";

const RESULT_WORD = { W: "Beat", D: "Drew with", L: "Lost to" } as const;

/** The table week by week, following one team at a time. */
export function PositionHistory({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const weeks = useMemo(() => positionsByGameweek(data.league), [data.league]);
  const table = useMemo(() => computeStandings(data.league), [data.league]);
  const [picked, setPicked] = useState<number | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  const id = picked ?? myTeam ?? table[0]?.entryId;
  const last = weeks.length;
  if (id === undefined || last < 2) {
    return (
      <section>
        <SectionHead title="Position each week" />
        <p className="notice">The chart appears after gameweek 2.</p>
      </section>
    );
  }
  const gw = Math.min(week ?? last, last);
  const sum = positionSummary(weeks, id);

  return (
    <section>
      <SectionHead title="Position each week">
        <ManagerSelect data={data} value={id} onChange={setPicked} label="Team to follow" />
      </SectionHead>
      {sum && (
        <div className="stat-row">
          <StatTile label="Now" value={ordinal(sum.now)} />
          <StatTile label={`Highest, GW${sum.highest.event}`} value={ordinal(sum.highest.place)} />
          <StatTile label={`Lowest, GW${sum.lowest.event}`} value={ordinal(sum.lowest.place)} />
        </div>
      )}
      <Chart data={data} weeks={weeks} order={table.map((r) => r.entryId)} id={id} myTeam={myTeam} gw={gw} onTeam={setPicked} onWeek={setWeek} />
      <div className="card position-week">
        <GameweekPicker event={gw} max={last} home={last} onPick={setWeek} />
        <WeekLine data={data} weeks={weeks} id={id} gw={gw} />
        {sum?.climb && (
          <p className="hint">
            Biggest climb: {places(sum.climb.places)} in GW{sum.climb.event}
          </p>
        )}
        {sum?.drop && (
          <p className="hint">
            Biggest drop: {places(sum.drop.places)} in GW{sum.drop.event}
          </p>
        )}
      </div>
    </section>
  );
}

const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

type Weeks = ReturnType<typeof positionsByGameweek>;

/** "Ben: 4th, up 3 places. Beat Tom 45-30." (a non-breaking hyphen keeps the score on one line) */
function WeekLine({ data, weeks, id, gw }: { data: LeagueData; weeks: Weeks; id: number; gw: number }) {
  const place = weeks[gw - 1].positions.get(id);
  const before = gw > 1 ? weeks[gw - 2].positions.get(id) : undefined;
  const match = scores(data.league, gw, gw).find((s) => s.entryId === id);
  if (place === undefined) return null;
  const moved = before === undefined ? null : before - place;
  return (
    <p>
      <strong>
        {data.labels.get(id)}: {ordinal(place)}
      </strong>
      {moved !== null && (moved === 0 ? ", no change" : `, ${moved > 0 ? "up" : "down"} ${places(Math.abs(moved))}`)}
      {match && `. ${RESULT_WORD[match.result]} ${data.labels.get(match.opponent)} ${match.score}\u2011${match.against}`}.
    </p>
  );
}

function Chart({
  data,
  weeks,
  order,
  id,
  myTeam,
  gw,
  onTeam,
  onWeek,
}: {
  data: LeagueData;
  weeks: Weeks;
  /** Everyone in today's table order, for the names down the right. */
  order: number[];
  id: number;
  myTeam: number | null;
  gw: number;
  onTeam: (id: number) => void;
  onWeek: (gw: number) => void;
}) {
  const count = order.length;
  const W = 360;
  const pad = { l: 24, r: 84, t: 14, b: 24 };
  // Room for a tappable name per team.
  const rowH = 25;
  const H = pad.t + pad.b + (count - 1) * rowH;
  const x = (i: number) => pad.l + (i / (weeks.length - 1)) * (W - pad.l - pad.r);
  const y = (pos: number) => pad.t + (pos - 1) * rowH;
  const step = x(1) - x(0);
  const placeOf = (e: number, i: number) => weeks[i].positions.get(e) ?? count;
  const path = (e: number) => weeks.map((_, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(placeOf(e, i)).toFixed(1)}`).join(" ");
  // "GW12" needs about 30 units; label every nth week so they never touch.
  const labelEvery = Math.max(1, Math.ceil(30 / step));
  const mine = id === myTeam;
  const k = mine ? 1 : 2;

  return (
    <div className="card chart-card">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="position-chart"
        role="group"
        aria-label={`${data.labels.get(id)}'s league position after each gameweek: ${weeks.map((w, i) => `GW${w.event} ${ordinal(placeOf(id, i))}`).join(", ")}`}
      >
        {[1, Math.ceil(count / 2), count].map((p) => (
          <g key={p}>
            <line x1={pad.l} x2={W - pad.r} y1={y(p)} y2={y(p)} className="grid" />
            <text x={pad.l - 8} y={y(p) + 4} className="axis" textAnchor="end">
              {p}
            </text>
          </g>
        ))}
        {weeks.map(
          (w, i) =>
            // Every week once there are more than fit: the first, the last, and every nth between.
            (i === 0 || i === weeks.length - 1 || (i % labelEvery === 0 && weeks.length - 1 - i >= labelEvery)) && (
              <text key={w.event} x={x(i)} y={H - 4} className="axis" textAnchor="middle">
                GW{w.event}
              </text>
            ),
        )}
        {order
          .filter((e) => e !== id && e !== myTeam)
          .map((e) => (
            <path key={e} d={path(e)} className="line-other" />
          ))}
        {myTeam !== null && !mine && order.includes(myTeam) && <path d={path(myTeam)} className="line-me" />}
        <line x1={x(gw - 1)} x2={x(gw - 1)} y1={y(1)} y2={y(count)} className="gw-marker" />
        <path d={path(id)} className={`line-hl s-line${k}`} />
        {weeks.map((w, i) => (
          <circle key={w.event} cx={x(i)} cy={y(placeOf(id, i))} r={w.event === gw ? 6 : 3.5} className={`dot s-dot${k}`} />
        ))}
        {weeks.map((w, i) => (
          <rect
            key={w.event}
            x={x(i) - step / 2}
            y={0}
            // The last week stops short of the names.
            width={i === weeks.length - 1 ? Math.min(step, step / 2 + 8) : step}
            height={H}
            className="hit"
            onClick={() => onWeek(w.event)}
          >
            <title>
              GW{w.event}: {ordinal(placeOf(id, i))}
            </title>
          </rect>
        ))}
        {order.map((e, i) => (
          <g
            key={e}
            className="pick-team"
            role="button"
            tabIndex={0}
            aria-pressed={e === id}
            aria-label={`Follow ${data.labels.get(e)}`}
            onClick={() => onTeam(e)}
            onKeyDown={(k) => {
              if (k.key !== "Enter" && k.key !== " ") return;
              k.preventDefault();
              onTeam(e);
            }}
          >
            <rect x={W - pad.r + 9} y={y(i + 1) - rowH / 2} width={pad.r - 9} height={rowH} className="hit" />
            <text x={W - pad.r + 12} y={y(i + 1) + 4} className={`end-label${e === id ? " sel" : e === myTeam ? " me" : ""}`} pointerEvents="none">
              {i + 1} {data.labels.get(e)}
            </text>
          </g>
        ))}
      </svg>
      <p className="hint chart-note">
        Tap a name to follow that team, or a gameweek to see what happened.
        {myTeam !== null && (mine ? " Your team is in blue." : " Your team is the thin blue line.")}
      </p>
    </div>
  );
}
