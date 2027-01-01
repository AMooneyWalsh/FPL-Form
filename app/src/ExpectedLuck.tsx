import { useMemo } from "react";
import { expectedLuck, type XLuckRow } from "../../shared/expected";
import type { TableBlock } from "../../shared/share";
import { Explainer, Manager, Pts, RowNo, ScrollTable, SectionHead } from "./bits";
import type { LeagueData } from "./data";
import { usePointsBreakdowns } from "./points";
import { ShareButton } from "./ShareButton";
import { sectionCard, signed, toneOf, who } from "./shareCards";

/** League > Luck, second layer: every match replayed on expected points (from FPL's xG, xA and xGC). */
export function useExpectedLuck(data: LeagueData, from: number, to: number): XLuckRow[] | null | "error" {
  const breakdowns = usePointsBreakdowns(data.seasons.lastEvent);
  return useMemo(() => {
    if (breakdowns.status === "error") return "error";
    if (breakdowns.status !== "ready") return null;
    const gws = data.seasons.gameweeks.filter((g) => g.event >= from && g.event <= to);
    return expectedLuck(data.league, gws, breakdowns.value.weeks, (el) => data.players.get(el)?.position);
  }, [data, breakdowns, from, to]);
}

const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const signedOne = (n: number) => (n > 0 ? `+${one(n)}` : one(n));

/** The expected table as a share block. */
export function expectedLuckBlock(data: LeagueData, rows: XLuckRow[], myTeam: number | null): TableBlock {
  return {
    kind: "table",
    columns: ["Manager", "xPts", "Pts", "Luck"],
    rows: rows.map((r, i) => ({
      mine: r.entryId === myTeam,
      cells: [`${i + 1}  ${who(data, r.entryId)}`, String(r.xPoints), String(r.points), { text: signed(r.luck), tone: toneOf(r.luck) }],
    })),
    note: "xPts: league points if every match had gone the way the expected scores said. Luck is real points minus that.",
  };
}

/** The expected table with every column the site shows, for wide pictures. */
export function expectedLuckFullBlock(data: LeagueData, rows: XLuckRow[], myTeam: number | null): TableBlock {
  const tone = (n: number) => (n > 0 ? ("good" as const) : n < 0 ? ("bad" as const) : undefined);
  return {
    kind: "table",
    columns: ["Manager", "xPts", "Pts", "Luck", "xW-D-L", "W-D-L", "Scored", "Against"],
    strong: 1,
    rows: rows.map((r, i) => ({
      mine: r.entryId === myTeam,
      cells: [
        `${i + 1}  ${who(data, r.entryId)}`,
        String(r.xPoints),
        String(r.points),
        { text: signed(r.luck), tone: toneOf(r.luck) },
        `${r.xWins}-${r.xDraws}-${r.xLosses}`,
        `${r.wins}-${r.draws}-${r.losses}`,
        { text: signedOne(r.finishing), tone: tone(r.finishing) },
        { text: signedOne(r.opponents), tone: tone(-r.opponents) },
      ],
    })),
    note: "xPts: league points on expected scores. Scored: your players' points minus their expected. Against: the same for the teams you played.",
  };
}

export function ExpectedLuck({ data, myTeam, rows, range }: { data: LeagueData; myTeam: number | null; rows: XLuckRow[] | null | "error"; range: string }) {
  if (rows === "error") return <p className="notice error">Couldn't load the expected stats. Try again in a minute.</p>;
  if (rows === null) return <p className="hint">Loading expected points…</p>;
  if (rows.every((r) => r.played === 0)) return null;
  const best = Math.max(...rows.map((r) => r.luck));
  const worst = Math.min(...rows.map((r) => r.luck));
  const names = (luck: number) => rows.filter((r) => r.luck === luck).map((r) => data.labels.get(r.entryId)).join(", ");
  const finisher = [...rows].sort((a, b) => b.finishing - a.finishing)[0];
  return (
    <section>
      <SectionHead title="Expected points">
        <ShareButton
          what="expected points luck"
          card={() =>
            sectionCard(data, {
              title: "Expected points table",
              subtitle: range,
              blocks: [expectedLuckBlock(data, rows, myTeam)],
              caption: `Expected points table: ${names(best)} the luckiest (${signed(best)} league points), ${names(worst)} the unluckiest (${worst}).`,
              file: "expected-luck",
            })
          }
          full={() =>
            sectionCard(data, {
              title: "Expected points table",
              subtitle: range,
              wide: true,
              blocks: [expectedLuckFullBlock(data, rows, myTeam)],
              caption: `Expected points table: ${names(best)} the luckiest (${signed(best)} league points), ${names(worst)} the unluckiest (${worst}).`,
              file: "expected-luck-full",
            })
          }
        />
      </SectionHead>
      <p className="hint">The table if every match had gone the way the underlying numbers said.</p>
      <Explainer>
        <p>
          Each player's score is rebuilt from FPL's own expected goals (xG), expected assists (xA) and expected goals
          conceded (xGC) for every match: a player with 0.4 xG gets 40% of a goal's points, and clean sheet chances come
          from how many goals his side was expected to let in. Minutes, cards, saves, bonus and defensive contributions
          count as they happened.
        </p>
        <p>
          Every head to head is then replayed on those expected scores (a draw when they round to the same number).
          Luck is real league points minus expected. "Scored" shows how far your players beat or missed their numbers;
          "Against" is the same for the teams you played, so plus there means opponents ran hot against you.
        </p>
      </Explainer>
      <div className="verdicts">
        <div className="card verdict-card">
          <div className="hint">Luckiest</div>
          <div className="verdict-big">{names(best)}</div>
          <div className="pts-pos">{signed(best)} league pts</div>
        </div>
        <div className="card verdict-card">
          <div className="hint">Unluckiest</div>
          <div className="verdict-big">{names(worst)}</div>
          <div className="pts-neg">{worst} league pts</div>
        </div>
      </div>
      <ScrollTable>
        <table className="data">
          <thead>
            <tr>
              <th className="left">Manager</th>
              <th className="num" title="League points on expected scores">
                xPts
              </th>
              <th className="num">Pts</th>
              <th className="num">Luck</th>
              <th className="num" title="Real record on expected scores">
                xW-D-L
              </th>
              <th className="num" title="Points scored minus expected">
                Scored
              </th>
              <th className="num" title="Opponents' points minus their expected">
                Against
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.entryId} className={r.entryId === myTeam ? "mine" : undefined}>
                <td className="left">
                  <RowNo>{i + 1}</RowNo>
                  <Manager id={r.entryId} data={data} />
                </td>
                <td className="num strong">{r.xPoints}</td>
                <td className="num">{r.points}</td>
                <td className="num">
                  <Pts n={r.luck} signed />
                </td>
                <td className="num">
                  {r.xWins}-{r.xDraws}-{r.xLosses}
                </td>
                <td className={`num ${r.finishing > 0 ? "pts-pos" : r.finishing < 0 ? "pts-neg" : ""}`}>{signedOne(r.finishing)}</td>
                <td className={`num ${r.opponents > 0 ? "pts-neg" : r.opponents < 0 ? "pts-pos" : ""}`}>{signedOne(r.opponents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {finisher && finisher.finishing > 0 && (
        <p className="hint">
          Best at beating their numbers: <Manager id={finisher.entryId} data={data} mine={myTeam} />, {signedOne(finisher.finishing)} points
          above expected.
        </p>
      )}
    </section>
  );
}
