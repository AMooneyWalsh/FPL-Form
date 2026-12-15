import { useMemo, useState } from "react";
import {
  fixtureLuck,
  lastFinishedEvent,
  positionsByGameweek,
  records,
  streaks,
  type LuckRow,
  type Score,
} from "../../shared/results";
import { computeStandings } from "../../shared/standings";
import { Explainer, Manager, ManagerSelect, Pts, ScrollTable, SectionHead, SubNav } from "./bits";
import type { LeagueData } from "./data";
import { OddsView } from "./OddsPage";
import { PowerView } from "./PowerView";
import { RivalryView } from "./RivalryView";
import { RecapView } from "./RecapPage";
import { ExpectedLuck, expectedLuckBlock, expectedLuckFullBlock, useExpectedLuck } from "./ExpectedLuck";
import { PageShare, ShareButton } from "./ShareButton";
import type { ShareBlock, TableBlock } from "../../shared/share";
import { linesRows, sectionCard, signed, standingsCard, standingsPhoneCard, toneOf, who } from "./shareCards";
import { StandingsTable } from "./StandingsTable";

export const LEAGUE_VIEWS = [
  { id: "table", label: "Table", hint: "Standings, and everyone's position week by week" },
  { id: "power", label: "Power", hint: "Who's actually strongest right now" },
  { id: "recap", label: "Recap", hint: "What happened in any gameweek" },
  { id: "form", label: "Form", hint: "The table over the last few weeks" },
  { id: "h2h", label: "H2H", hint: "Any two managers, every meeting and trade" },
  { id: "odds", label: "Odds", hint: "Everyone's chances of each prize and forfeit" },
] as const;
export type LeagueView = (typeof LEAGUE_VIEWS)[number]["id"];

export function LeaguePage({ data, myTeam, view }: { data: LeagueData; myTeam: number | null; view: LeagueView }) {
  return (
    <>
      <SubNav page="league" views={LEAGUE_VIEWS} current={view} label="League sections" />
      {view === "table" && <TableView data={data} myTeam={myTeam} />}
      {view === "power" && <PowerView data={data} myTeam={myTeam} />}
      {view === "recap" && <RecapView data={data} myTeam={myTeam} />}
      {view === "form" && <FormView data={data} myTeam={myTeam} />}
      {view === "h2h" && <RivalryView data={data} myTeam={myTeam} />}
      {view === "odds" && <OddsView data={data} myTeam={myTeam} />}
    </>
  );
}

// ---------------------------------------------------------------- table

function TableView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const standings = useMemo(() => computeStandings(data.league), [data]);
  const [compare, setCompare] = useState<number | null>(null);
  const last = lastFinishedEvent(data.league);
  return (
    <>
      <section>
        <SectionHead title="League table">
          {last > 0 && (
            <ShareButton
              what="the league table"
              card={() => standingsPhoneCard(data, standings, myTeam, { title: "League table", subtitle: `After GW${last}`, file: `table-gw${last}` })}
              full={() => standingsCard(data, standings, myTeam, { title: "League table", subtitle: `After GW${last}`, file: `table-gw${last}-full` })}
            />
          )}
        </SectionHead>
        <StandingsTable rows={standings} myTeam={myTeam} />
      </section>
      <section>
        <SectionHead title="Position each week">
          <ManagerSelect data={data} value={compare} onChange={setCompare} placeholder="Compare with…" exclude={myTeam} label="Compare with" />
        </SectionHead>
        <PositionChart data={data} myTeam={myTeam} compare={compare} />
      </section>
    </>
  );
}

function PositionChart({ data, myTeam, compare }: { data: LeagueData; myTeam: number | null; compare: number | null }) {
  const weeks = useMemo(() => positionsByGameweek(data.league), [data]);
  const count = data.entries.size;
  if (weeks.length < 2) return <p className="notice">The chart appears after gameweek 2.</p>;

  const W = 360;
  const H = 260;
  const pad = { l: 26, r: 84, t: 10, b: 24 };
  const x = (i: number) => pad.l + (i / (weeks.length - 1)) * (W - pad.l - pad.r);
  const y = (pos: number) => pad.t + ((pos - 1) / (count - 1)) * (H - pad.t - pad.b);
  const path = (id: number) =>
    weeks.map((w, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(w.positions.get(id) ?? count).toFixed(1)}`).join(" ");
  const highlighted = [myTeam, compare].filter((id): id is number => id !== null);
  const others = [...data.entries.keys()].filter((id) => !highlighted.includes(id));
  // "GW12" needs about 30 units; label every nth week so they never touch.
  const labelEvery = Math.max(1, Math.ceil(30 / ((W - pad.l - pad.r) / Math.max(1, weeks.length - 1))));

  return (
    <div className="card chart-card">
      <svg viewBox={`0 0 ${W} ${H}`} className="position-chart" role="img" aria-label="League position after each gameweek">
        {[1, Math.ceil(count / 2), count].map((p) => (
          <g key={p}>
            <line x1={pad.l} x2={W - pad.r} y1={y(p)} y2={y(p)} className="grid" />
            <text x={pad.l - 6} y={y(p) + 4} className="axis" textAnchor="end">
              {p}
            </text>
          </g>
        ))}
        {weeks.map(
          (w, i) =>
            // Every week once there are more than fit: the first, the last, and every nth between.
            (i === 0 || i === weeks.length - 1 || (i % labelEvery === 0 && weeks.length - 1 - i >= labelEvery / 2)) && (
              <text key={w.event} x={x(i)} y={H - 6} className="axis" textAnchor="middle">
                GW{w.event}
              </text>
            ),
        )}
        {others.map((id) => (
          <path key={id} d={path(id)} className="line-other" />
        ))}
        {highlighted.map((id) => {
          const k = id === myTeam ? 0 : 1;
          const last = weeks.at(-1)!.positions.get(id) ?? count;
          return (
            <g key={id}>
              <path d={path(id)} className={`line-hl s-line${k + 1}`} />
              {weeks.map((w, i) => (
                <circle key={w.event} cx={x(i)} cy={y(w.positions.get(id) ?? count)} r={4} className={`dot s-dot${k + 1}`}>
                  <title>
                    {data.labels.get(id)}: {ordinal(w.positions.get(id) ?? count)} after GW{w.event}
                  </title>
                </circle>
              ))}
              <text x={x(weeks.length - 1) + 8} y={y(last) + 4} className="end-label">
                {data.labels.get(id)} {ordinal(last)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="hint chart-note">
        Grey lines are everyone else.{myTeam !== null && " Your team is in blue."}
        {compare !== null && ` ${data.labels.get(compare)} is in orange.`}
        {myTeam === null && compare === null && " Pick a manager above to follow their line."}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- form

function useRange(data: LeagueData) {
  const last = lastFinishedEvent(data.league);
  const [span, setSpan] = useState(0); // 0 = all
  const from = span === 0 ? 1 : Math.max(1, last - span + 1);
  return { last, span, setSpan, from };
}

function RangePicker({ span, setSpan, last }: { span: number; setSpan: (n: number) => void; last: number }) {
  const options = [3, 5, 10].filter((n) => n < last);
  return (
    <div className="chips small" role="group" aria-label="Gameweeks">
      {options.map((n) => (
        <button key={n} className={span === n ? "chip-btn active" : "chip-btn"} onClick={() => setSpan(n)}>
          Last {n}
        </button>
      ))}
      <button className={span === 0 ? "chip-btn active" : "chip-btn"} onClick={() => setSpan(0)}>
        All
      </button>
    </div>
  );
}

function FormView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const { last, span, setSpan, from } = useRange(data);
  const rows = useMemo(() => computeStandings(data.league, last, from), [data, last, from]);
  return (
    <section>
      <SectionHead title="Form">
        {last > 0 && (
          <ShareButton
            what="the form table"
            card={() =>
              standingsPhoneCard(data, rows, myTeam, {
                title: "Form table",
                subtitle: from === last ? `GW${last} only` : `GW${from} to GW${last}`,
                file: `form-gw${from}-${last}`,
              })
            }
            full={() =>
              standingsCard(data, rows, myTeam, {
                title: "Form table",
                subtitle: from === last ? `GW${last} only` : `GW${from} to GW${last}`,
                file: `form-gw${from}-${last}-full`,
              })
            }
          />
        )}
      </SectionHead>
      <p className="hint">
        The table over just GW{from}–{last}.
      </p>
      <RangePicker span={span} setSpan={setSpan} last={last} />
      <StandingsTable rows={rows} myTeam={myTeam} />
    </section>
  );
}

// ---------------------------------------------------------------- luck

export function LuckView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const { last, span, setSpan, from } = useRange(data);
  const rows = useMemo(() => fixtureLuck(data.league, from, last), [data, from, last]);
  const [who, setWho] = useState<number | null>(null);
  const shown = rows.find((r) => r.entryId === (who ?? myTeam)) ?? rows[0];
  const best = Math.max(...rows.map((r) => r.luck));
  const worst = Math.min(...rows.map((r) => r.luck));
  const names = (luck: number) => rows.filter((r) => r.luck === luck).map((r) => data.labels.get(r.entryId)).join(", ");
  const xRows = useExpectedLuck(data, from, last);
  const range = from === 1 ? `All season, to GW${last}` : `GW${from} to GW${last}`;
  const fixtureTable = (): TableBlock => ({
    kind: "table",
    title: "Fixture luck",
    columns: ["Manager", "Exp W", "Won", "Luck"],
    rows: [...rows]
      .sort((a, b) => b.luck - a.luck)
      .map((r) => ({
        mine: r.entryId === myTeam,
        cells: [data.labels.get(r.entryId) ?? "Someone", String(r.expectedWins), String(r.wins), { text: signed(r.luck), tone: toneOf(r.luck) }],
      })),
    note: "Exp W: weeks they beat the league's middle score. Luck is wins minus that.",
  });
  const fixtureFullTable = (): TableBlock => ({
    kind: "table",
    title: "Fixture luck",
    columns: ["Manager", "Played", "Exp W", "W-D-L", "Luck", "Scored", "Against"],
    strong: 4,
    rows: [...rows]
      .sort((a, b) => b.luck - a.luck)
      .map((r) => ({
        mine: r.entryId === myTeam,
        cells: [
          data.labels.get(r.entryId) ?? "Someone",
          String(r.played),
          String(r.expectedWins),
          `${r.wins}-${r.draws}-${r.losses}`,
          { text: signed(r.luck), tone: toneOf(r.luck) },
          String(r.pointsFor),
          String(r.pointsAgainst),
        ],
      })),
    note: "Exp W: weeks they beat the league's middle score. Luck is wins minus that. Against: points scored against them.",
  });
  const luckCaption = () => `Luck: ${names(best)} the jammiest on fixtures (${signed(best)}).`;
  if (rows.every((r) => r.played === 0)) {
    return <p className="notice">No results yet. Fixture luck starts after gameweek 1.</p>;
  }

  return (
    <>
      <PageShare
        what="both kinds of luck"
        card={() =>
          sectionCard(data, {
            title: "Luck",
            subtitle: range,
            blocks: [
              fixtureTable(),
              ...(Array.isArray(xRows) ? [{ ...expectedLuckBlock(data, xRows, myTeam), title: "Expected points table" } as ShareBlock] : []),
            ],
            caption: luckCaption(),
            file: `luck-all-gw${from}-${last}`,
          })
        }
        full={() =>
          sectionCard(data, {
            title: "Luck",
            subtitle: range,
            wide: true,
            blocks: [
              fixtureFullTable(),
              ...(Array.isArray(xRows) ? [{ ...expectedLuckFullBlock(data, xRows, myTeam), title: "Expected points table" } as ShareBlock] : []),
            ],
            caption: luckCaption(),
            file: `luck-all-gw${from}-${last}-full`,
          })
        }
      />
      <section>
        <SectionHead title="Fixture luck">
          <ShareButton
            what="fixture luck"
            card={() =>
              sectionCard(data, {
                title: "Fixture luck",
                subtitle: range,
                blocks: [{ ...fixtureTable(), title: undefined }],
                caption: `Fixture luck: ${names(best)} the jammiest (${signed(best)}), ${names(worst)} the most robbed (${worst}).`,
                file: `luck-gw${from}-${last}`,
              })
            }
            full={() =>
              sectionCard(data, {
                title: "Fixture luck",
                subtitle: range,
                wide: true,
                blocks: [{ ...fixtureFullTable(), title: undefined }],
                caption: `Fixture luck: ${names(best)} the jammiest (${signed(best)}), ${names(worst)} the most robbed (${worst}).`,
                file: `luck-gw${from}-${last}-full`,
              })
            }
          />
        </SectionHead>
        <p className="hint">Wins compared with how often you outscored the league's middle score.</p>
        <Explainer>
          <p>
            In any gameweek, scoring more than the league's median (the middle score) should normally win. "Expected
            wins" counts those weeks. Luck is actual wins minus expected: plus means jammy, minus means robbed.
          </p>
        </Explainer>
        <RangePicker span={span} setSpan={setSpan} last={last} />
        <div className="verdicts">
          <div className="card verdict-card">
            <div className="hint">Jammiest</div>
            <div className="verdict-big">{names(best)}</div>
            <div className="pts-pos">
              {best > 0 ? `+${best}` : best} {Math.abs(best) === 1 ? "win" : "wins"}
            </div>
          </div>
          <div className="card verdict-card">
            <div className="hint">Most robbed</div>
            <div className="verdict-big">{names(worst)}</div>
            <div className="pts-neg">
              {worst} {Math.abs(worst) === 1 ? "win" : "wins"}
            </div>
          </div>
        </div>
        <ScrollTable>
          <table className="data">
            <thead>
              <tr>
                <th className="left">Manager</th>
                <th className="num">Exp W</th>
                <th className="num">Won</th>
                <th className="num">Luck</th>
                <th className="num">Avg vs</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.entryId} className={r.entryId === myTeam ? "mine" : undefined}>
                  <td className="left">
                    <Manager id={r.entryId} data={data} />
                  </td>
                  <td className="num">{r.expectedWins}</td>
                  <td className="num">{r.wins}</td>
                  <td className="num strong">
                    <Pts n={r.luck} signed />
                  </td>
                  <td className="num">{r.played ? Math.round(r.pointsAgainst / r.played) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
        <p className="hint">"Avg vs" is the average score of their opponents each week.</p>
      </section>
      <ExpectedLuck data={data} myTeam={myTeam} rows={xRows} range={range} />
      <section>
        <SectionHead title="Week by week">
          <ManagerSelect data={data} value={shown.entryId} onChange={setWho} label="Whose weeks" />
        </SectionHead>
        <WeekStrip row={shown} />
      </section>
    </>
  );
}

function WeekStrip({ row }: { row: LuckRow }) {
  return (
    <div className="weeks">
      {row.weeks.map((w) => {
        const robbed = w.aboveMedian === true && w.result === "L";
        const jammy = w.aboveMedian === false && w.result === "W";
        return (
          <div key={w.event} className={`week ${robbed ? "robbed" : jammy ? "jammy" : ""}`}>
            <div className="week-gw">GW{w.event}</div>
            <div className={`chip ${w.result}`}>{w.result}</div>
            <div className="week-score">{w.score}</div>
            <div className="week-median">median {w.median}</div>
            {robbed && <div className="week-tag">robbed</div>}
            {jammy && <div className="week-tag">jammy</div>}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- records

export function RecordsView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const st = useMemo(() => streaks(data.league), [data]);
  const rec = useMemo(() => records(data.league), [data]);
  const order = useMemo(() => computeStandings(data.league).map((r) => r.entryId), [data]);
  const sorted = [...st].sort((x, y) => order.indexOf(x.entryId) - order.indexOf(y.entryId));
  const last = lastFinishedEvent(data.league);
  const recordRows = (rows: Score[], show: (r: Score) => string, n = 3) =>
    linesRows(
      rows.slice(0, n).map((r) => ({ id: r.entryId, label: `${who(data, r.entryId)} · GW${r.event}`, value: show(r) })),
      myTeam,
    );
  const streaksTable: ShareBlock = {
    kind: "table",
    columns: ["Manager", "Now", "Best W", "Unbeaten", "Worst L"],
    strong: 1,
    rows: sorted.map((s) => ({
      mine: s.entryId === myTeam,
      cells: [
        who(data, s.entryId),
        s.currentType
          ? { text: `${s.current}${s.currentType}`, tone: s.currentType === "W" ? "good" : s.currentType === "L" ? "bad" : undefined }
          : "–",
        String(s.longestWin),
        String(s.longestUnbeaten),
        String(s.longestLoss),
      ],
    })),
    note: "Unbeaten counts draws too. Worst L is the longest losing run.",
  };
  const vs = (r: Score) => data.labels.get(r.opponent) ?? "someone";
  const recordLines = (n: number): ShareBlock[] => [
    { kind: "lines", title: "Highest scores", rows: recordRows(rec.highest, (r) => String(r.score), n) },
    { kind: "lines", title: "Lowest scores", rows: recordRows(rec.lowest, (r) => String(r.score), n) },
    { kind: "lines", title: "Biggest wins", rows: recordRows(rec.biggestWins, (r) => `${r.score}–${r.against}`, n) },
    {
      kind: "lines",
      title: "Lowest winning scores",
      rows: linesRows(rec.lowestWinning.slice(0, n).map((r) => ({ id: r.entryId, label: `${who(data, r.entryId)} beat ${vs(r)} · GW${r.event}`, value: String(r.score) })), myTeam),
    },
    {
      kind: "lines",
      title: "Highest losing scores",
      rows: linesRows(rec.highestLosing.slice(0, n).map((r) => ({ id: r.entryId, label: `${who(data, r.entryId)} lost to ${vs(r)} · GW${r.event}`, value: String(r.score) })), myTeam),
    },
  ];
  return (
    <>
      {last > 0 && (
        <PageShare
          what="the streaks and records"
          card={() =>
            sectionCard(data, {
              title: "Streaks and records",
              subtitle: `This season, to GW${last}`,
              blocks: [streaksTable, ...recordLines(3)],
              caption: rec.highest[0]
                ? `Streaks and records: highest score ${rec.highest[0].score} by ${who(data, rec.highest[0].entryId)} in GW${rec.highest[0].event}.`
                : "Streaks and records.",
              file: `records-phone-gw${last}`,
            })
          }
          full={() => {
            const lines = recordLines(10);
            return sectionCard(data, {
              title: "Streaks and records",
              subtitle: `This season, to GW${last}`,
              wide: true,
              blocks: [{ kind: "columns", weights: [1.25, 1], columns: [[{ ...streaksTable, compact: true } as ShareBlock, lines[3]], [lines[0], lines[1], lines[2], lines[4]]] }],
              caption: rec.highest[0]
                ? `Streaks and records: highest score ${rec.highest[0].score} by ${who(data, rec.highest[0].entryId)} in GW${rec.highest[0].event}.`
                : "Streaks and records.",
              file: `records-all-gw${last}`,
            });
          }}
        />
      )}
      <section>
        <SectionHead title="Streaks">
          {last > 0 && (
            <ShareButton
              what="the streaks table"
              card={() =>
                sectionCard(data, {
                  title: "Streaks",
                  subtitle: `After GW${last}`,
                  blocks: [streaksTable],
                  caption: `Streaks after GW${last}.`,
                  file: `streaks-gw${last}`,
                })
              }
            />
          )}
        </SectionHead>
        <ScrollTable>
          <table className="data">
            <thead>
              <tr>
                <th className="left">Manager</th>
                <th className="num">Now</th>
                <th className="num" title="Longest winning run">
                  Best W
                </th>
                <th className="num" title="Longest run without losing">
                  Unbeaten
                </th>
                <th className="num" title="Longest losing run">
                  Worst L
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((s) => (
                <tr key={s.entryId} className={s.entryId === myTeam ? "mine" : undefined}>
                  <td className="left">
                    <Manager id={s.entryId} data={data} />
                  </td>
                  <td className="num">
                    {s.currentType ? (
                      <span className={`chip ${s.currentType} wide`}>
                        {s.current}
                        {s.currentType}
                      </span>
                    ) : (
                      "–"
                    )}
                  </td>
                  <td className="num">{s.longestWin}</td>
                  <td className="num">{s.longestUnbeaten}</td>
                  <td className="num">{s.longestLoss}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      </section>
      <section>
        <SectionHead title="Records">
          {rec.highest.length > 0 && (
            <ShareButton
              what="the league records"
              card={() =>
                sectionCard(data, {
                  title: "Records",
                  subtitle: `This season, to GW${last}`,
                  blocks: recordLines(3).slice(0, 3),
                  caption: `League records: highest score ${rec.highest[0].score} by ${who(data, rec.highest[0].entryId)} in GW${rec.highest[0].event}.`,
                  file: `records-gw${last}`,
                })
              }
              full={() => {
                const lines = recordLines(10);
                return sectionCard(data, {
                  title: "Records",
                  subtitle: `The top 10 of each, this season, to GW${last}`,
                  wide: true,
                  blocks: [{ kind: "columns", columns: [[lines[0], lines[1], lines[2]], [lines[3], lines[4]]] }],
                  caption: `League records: highest score ${rec.highest[0].score} by ${who(data, rec.highest[0].entryId)} in GW${rec.highest[0].event}.`,
                  file: `records-gw${last}-full`,
                });
              }}
            />
          )}
        </SectionHead>
        <div className="two-col">
          <RecordList title="Highest scores" rows={rec.highest} data={data} myTeam={myTeam} show="result" />
          <RecordList title="Lowest scores" rows={rec.lowest} data={data} myTeam={myTeam} show="result" />
          <RecordList title="Biggest wins" rows={rec.biggestWins} data={data} myTeam={myTeam} show="margin" />
          <RecordList title="Lowest winning scores" rows={rec.lowestWinning} data={data} myTeam={myTeam} show="beat" />
          <RecordList title="Highest losing scores" rows={rec.highestLosing} data={data} myTeam={myTeam} show="lostTo" />
        </div>
      </section>
    </>
  );
}

function RecordList({
  title,
  rows,
  data,
  myTeam,
  show,
}: {
  title: string;
  rows: Score[];
  data: LeagueData;
  myTeam: number | null;
  show: "result" | "margin" | "beat" | "lostTo";
}) {
  return (
    <div className="card">
      <h3 className="card-title">{title}</h3>
      {rows.length === 0 && <p className="hint">No results yet.</p>}
      <ol className="plain pick-list records-list">
        {rows.map((r) => (
          <li key={`${r.event}-${r.entryId}`} className={r.entryId === myTeam ? "is-mine record-row" : "record-row"}>
            <span>
              <Manager id={r.entryId} data={data} /> <span className="player-meta">GW{r.event}</span>
            </span>
            <span className="record-detail">
              <strong>{show === "margin" ? `+${r.score - r.against}` : r.score}</strong>{" "}
              <span className="player-meta">
                {show === "margin" && `${r.score}–${r.against} v ${data.labels.get(r.opponent)}`}
                {show === "result" && `${r.result === "D" ? "drew" : r.result === "W" ? "beat" : "lost to"} ${data.labels.get(r.opponent)}`}
                {show === "beat" && `beat ${data.labels.get(r.opponent)} (${r.against})`}
                {show === "lostTo" && `lost to ${data.labels.get(r.opponent)} (${r.against})`}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- bits

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
