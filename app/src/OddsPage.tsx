import { useMemo, type CSSProperties } from "react";
import { lowestEachWeek, nextEventToPlay, seasonOdds, squadStrength, type OddsRow } from "../../shared/odds";
import { lastFinishedEvent } from "../../shared/results";
import type { Envelope, Player } from "../../shared/types";
import { useApi } from "./api";
import { Explainer, Manager, OnThisPage, ScrollTable, SectionHead } from "./bits";
import { PageShare, ShareButton } from "./ShareButton";
import type { ShareBlock } from "../../shared/share";
import { sectionCard, who } from "./shareCards";
import type { LeagueData } from "./data";
import { SeasonTracker } from "./SeasonTracker";

/** Prizes and forfeits for 2026/27, as agreed in the group chat. `place` is 1-based. */
const PRIZES: { place: number; title: string; what: string; good: boolean }[] = [
  { place: 1, title: "1st", what: "MVP jersey paid by the league and picks the group photo", good: true },
  { place: 2, title: "2nd", what: "Gets the personal assistant", good: true },
  { place: 3, title: "3rd", what: "€40 Classic Football Shirts voucher", good: true },
  { place: 11, title: "11th", what: "Dinner at a 1-star restaurant in your postcode", good: false },
  { place: 12, title: "12th", what: "15 hours in McDonald's", good: false },
  { place: 13, title: "13th", what: "A day of annual leave doing life admin for 2nd place", good: false },
  { place: 14, title: "14th", what: "Walk the whole DART line, Greystones to Howth", good: false },
];

/** Each manager's squad strength from who they own now. */
export function useStrength(data: LeagueData): Map<number, number> {
  return useMemo(() => {
    const squads = new Map<number, Player[]>();
    for (const [playerId, owner] of data.owners) {
      const p = data.players.get(playerId);
      if (owner === null || !p) continue;
      squads.set(owner, [...(squads.get(owner) ?? []), p]);
    }
    return new Map([...squads].map(([id, squad]) => [id, squadStrength(squad)]));
  }, [data.owners, data.players]);
}

/** Runs the season simulation once per data refresh. */
export function useOdds(data: LeagueData): OddsRow[] {
  const strength = useStrength(data);
  return useMemo(() => seasonOdds(data.league, { strength }), [data.league, strength]);
}

/** Top of the group's main-game FPL league, who is immune from a forfeit. */
function useImmune(data: LeagueData): { entryId: number | null; name: string; total: number } | null {
  const classic = useApi<Envelope<{ standings: { name: string; rank: number; total: number }[] }>>("/api/classic", 1800);
  if (classic.status !== "ready") return null;
  const top = classic.value.data.standings.find((r) => r.rank === 1);
  if (!top) return null;
  const key = (s: string) => s.trim().toLowerCase();
  const match = [...data.entries.values()].find(
    (e) => key(`${e.player_first_name} ${e.player_last_name}`) === key(top.name),
  );
  return { entryId: match?.entry_id ?? null, name: top.name, total: top.total };
}

export function pct(p: number): string {
  if (p === 0) return "0%";
  if (p < 0.005) return "<1%";
  if (p > 0.995 && p < 1) return ">99%";
  return `${Math.round(p * 100)}%`;
}

const sumPlaces = (o: OddsRow, from: number, to: number) => o.places.slice(from - 1, to).reduce((a, b) => a + b, 0);
const avgFinish = (o: OddsRow) => o.places.reduce((a, p, i) => a + p * (i + 1), 0);

export function OddsView({ data, myTeam }: { data: LeagueData; myTeam: number | null }) {
  const strength = useStrength(data);
  const odds = useOdds(data);
  const immune = useImmune(data);
  const last = lastFinishedEvent(data.league);
  const stop = data.league.league.stop_event;
  const sorted = [...odds].sort((a, b) => avgFinish(a) - avgFinish(b));
  const top3 = (get: (o: OddsRow) => number) =>
    [...odds].sort((a, b) => get(b) - get(a)).filter((o) => get(o) > 0).slice(0, 3);
  const lowestWeeks = [...odds].filter((o) => o.worstWeek !== null).sort((a, b) => a.worstWeek! - b.worstWeek!);
  const selfies = lowestEachWeek(data.league);
  const latestSelfie = selfies.at(-1);
  const tally = new Map<number, number>();
  for (const w of selfies) for (const e of w.entryIds) tally.set(e, (tally.get(e) ?? 0) + 1);
  const selfieTally = [...tally].sort((a, b) => b[1] - a[1]);
  const nextGw = nextEventToPlay(data.league);

  /** Each prize and forfeit with its favourite and the next one (full: the next two). */
  const prizeBlocks = (full = false): ShareBlock[] => {
    const pick = (o: OddsRow | undefined, get: (o: OddsRow) => number) => (o ? `${who(data, o.entryId)} ${pct(get(o))}` : "–");
    const row = (label: string, get: (o: OddsRow) => number) => {
      const [first, second, third] = top3(get);
      return { mine: first?.entryId === myTeam, cells: [label, pick(first, get), pick(second, get), ...(full ? [pick(third, get)] : [])] };
    };
    const table = (title: string, rows: ReturnType<typeof row>[]) => ({
      kind: "table" as const,
      title,
      columns: full ? ["", "Favourite", "Next", "Then"] : ["", "Favourite", "Next"],
      strong: 1,
      rows,
    });
    return [
      table("Prizes", PRIZES.filter((p) => p.good).map((p) => row(p.title, (o) => o.places[p.place - 1]))),
      table("Forfeits", PRIZES.filter((p) => !p.good).map((p) => row(p.title, (o) => o.places[p.place - 1]))),
      table("Weekly punishments", [
        ...(nextGw !== null ? [row(`Selfies GW${nextGw}`, (o) => o.selfieNext)] : []),
        row("Cooking", (o) => o.lowestWeek),
      ]),
    ];
  };
  const everyoneTable = (full = false): ShareBlock => (
    {
      kind: "table",
      columns: full ? ["Manager", "Avg finish", "Title", "Top 3", "Mid table", "Bottom 4", "Last"] : ["Manager", "Title", "Top 3", "Bottom 4", "Last"],
      strong: full ? 2 : 1,
      rows: sorted.map((o) => ({
        mine: o.entryId === myTeam,
        cells: [
          who(data, o.entryId),
          ...(full ? [ordinal(Math.round(avgFinish(o)))] : []),
          pct(o.places[0]),
          { text: pct(sumPlaces(o, 1, 3)), tone: "good" as const },
          ...(full ? [pct(sumPlaces(o, 4, 10))] : []),
          { text: pct(sumPlaces(o, 11, 14)), tone: "bad" as const },
          pct(o.places[13]),
        ],
      })),
      note: full ? "Mid table is 4th to 10th. Bottom 4 is 11th to 14th, the forfeit places." : "Bottom 4 is 11th to 14th, the forfeit places.",
    }
  );
  const oddsCaption = () => `Season odds after GW${last}: ${who(data, sorted[0].entryId)} favourite for the title at ${pct(sorted[0].places[0])}.`;

  const Likely = ({ get }: { get: (o: OddsRow) => number }) => (
    <span>
      {top3(get).map((o, i) => (
        <span key={o.entryId}>
          {i > 0 && ", "}
          <Manager id={o.entryId} data={data} mine={myTeam} /> {pct(get(o))}
        </span>
      ))}
    </span>
  );

  return (
    <>
      <OnThisPage />
      {odds.length > 0 && (
        <PageShare
          what="the season odds, prizes and forfeits"
          card={() =>
            sectionCard(data, {
              title: "Season odds",
              subtitle: `After GW${last}, from 10,000 run-throughs`,
              blocks: [everyoneTable(), ...prizeBlocks()],
              caption: oddsCaption(),
              file: `odds-all-gw${last}`,
            })
          }
          full={() =>
            sectionCard(data, {
              title: "Season odds",
              subtitle: `After GW${last}, from 10,000 run-throughs`,
              wide: true,
              blocks: [everyoneTable(true), ...prizeBlocks(true), placeHeat(data, myTeam, sorted)],
              caption: oddsCaption(),
              file: `odds-all-gw${last}-full`,
            })
          }
        />
      )}
      <section>
        <h2>Season odds</h2>
        <p className="hint">
          {stop > last
            ? `Everyone's chances, from playing the last ${stop - last === 1 ? "gameweek" : `${stop - last} gameweeks`} 10,000 times.`
            : "The season's finished, so this is how it ended."}
        </p>
        <Explainer>
          <p>
            Each manager's likely weekly score mixes what they've scored so far with how strong their squad looks now, so
            a good trade moves the odds straight away. Early in the season it leans on the squad; later on, results take
            over.
          </p>
          <p>Updates whenever the league data does.</p>
        </Explainer>
        {immune && (
          <p className="notice">
            Immune from a forfeit right now:{" "}
            {immune.entryId ? <Manager id={immune.entryId} data={data} mine={myTeam} /> : immune.name}, top of the
            regular FPL league on {immune.total} points.
          </p>
        )}
      </section>

      <SeasonTracker data={data} myTeam={myTeam} odds={odds} strength={strength} />

      <section>
        <SectionHead title="Prizes and forfeits">
          <ShareButton
            what="who's likely to land each prize and forfeit"
            card={() => {
              return sectionCard(data, {
                title: "Prizes and forfeits",
                subtitle: `Most likely to land each one, after GW${last}`,
                blocks: prizeBlocks(),
                caption: `Prizes and forfeits: who's most likely to land each one after GW${last}.`,
                file: `prizes-gw${last}`,
              });
            }}
            full={() =>
              sectionCard(data, {
                title: "Prizes and forfeits",
                subtitle: `The three likeliest for each one, after GW${last}`,
                wide: true,
                blocks: prizeBlocks(true),
                caption: `Prizes and forfeits: who's most likely to land each one after GW${last}.`,
                file: `prizes-gw${last}-full`,
              })
            }
          />
        </SectionHead>
        <p className="hint">Most likely to land each one.</p>
        <ul className="plain odds-prizes">
          {PRIZES.map((p) => (
            <li key={p.place} className="card">
              <div className={p.good ? "pts-pos strong" : "pts-neg strong"}>{p.title}</div>
              <div className="hint">{p.what}</div>
              <Likely get={(o) => o.places[p.place - 1]} />
            </li>
          ))}
          <li className="card">
            <div className="pts-neg strong">Lowest score each gameweek</div>
            <div className="hint">
              A selfie every day that week for the time lapse.
              {latestSelfie && (
                <>
                  {" "}
                  GW{latestSelfie.event}: {latestSelfie.entryIds.map((e) => data.labels.get(e)).join(" and ")} (
                  {latestSelfie.score}).
                </>
              )}
              {selfieTally.length > 0 && (
                <>
                  {" "}
                  Most so far: {selfieTally.slice(0, 3).map(([e, c]) => `${data.labels.get(e)} ${c}`).join(", ")}.
                </>
              )}
            </div>
            {nextGw !== null && (
              <span>
                GW{nextGw}: <Likely get={(o) => o.selfieNext} />
              </span>
            )}
          </li>
          <li className="card">
            <div className="pts-neg strong">Two lowest gameweek scores</div>
            <div className="hint">
              Cook a three-course meal. Worst weeks so far:{" "}
              {lowestWeeks.slice(0, 2).map((o, i) => (
                <span key={o.entryId}>
                  {i > 0 && ", "}
                  {data.labels.get(o.entryId)} {o.worstWeek}
                </span>
              ))}
              .
            </div>
            <Likely get={(o) => o.lowestWeek} />
          </li>
        </ul>
      </section>

      <section>
        <SectionHead title="Everyone">
          <ShareButton
            what="everyone's season odds"
            card={() =>
              sectionCard(data, {
                title: "Season odds",
                subtitle: `After GW${last}, from 10,000 run-throughs`,
                blocks: [everyoneTable()],
                caption: oddsCaption(),
                file: `odds-gw${last}`,
              })
            }
            full={() =>
              sectionCard(data, {
                title: "Season odds",
                subtitle: `After GW${last}, from 10,000 run-throughs`,
                wide: true,
                blocks: [everyoneTable(true)],
                caption: oddsCaption(),
                file: `odds-gw${last}-full`,
              })
            }
          />
        </SectionHead>
        <ScrollTable>
          <table className="data">
            <thead>
              <tr>
                <th className="left">Manager</th>
                <th className="num">Title</th>
                <th className="num">Top 3</th>
                <th className="num">Bottom 4</th>
                <th className="num">Last</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((o) => (
                <tr key={o.entryId} className={o.entryId === myTeam ? "mine" : undefined}>
                  <td className="left">
                    <Manager id={o.entryId} data={data} />
                  </td>
                  <td className="num strong">{pct(o.places[0])}</td>
                  <td className="num">{pct(sumPlaces(o, 1, 3))}</td>
                  <td className="num">{pct(sumPlaces(o, 11, 14))}</td>
                  <td className="num">{pct(o.places[13])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
        <p className="hint">
          Bottom 4 is 11th to 14th, the forfeit places. The odds are a guide, not a promise: with this many weeks left
          they stay fairly open, and they'll sharpen as the season goes on.
        </p>
      </section>

      <PlaceGrid data={data} myTeam={myTeam} sorted={sorted} />
    </>
  );
}

const PRIZE_PLACES = new Set(PRIZES.filter((p) => p.good).map((p) => p.place));
const FORFEIT_PLACES = new Set(PRIZES.filter((p) => !p.good).map((p) => p.place));
const placeTone = (place: number) => (PRIZE_PLACES.has(place) ? ("good" as const) : FORFEIT_PLACES.has(place) ? ("bad" as const) : undefined);

/**
 * The finishing places grid as a share block. Grouped, it's 1st, 2nd, 3rd,
 * mid table and the forfeit places together, narrow enough for a phone.
 */
function placeHeat(data: LeagueData, myTeam: number | null, sorted: OddsRow[], grouped = false): ShareBlock {
  const n = sorted[0]?.places.length ?? 0;
  const groups: { label: string; from: number; to: number }[] = grouped
    ? [
        { label: "1st", from: 1, to: 1 },
        { label: "2nd", from: 2, to: 2 },
        { label: "3rd", from: 3, to: 3 },
        { label: "Mid", from: 4, to: n - 4 },
        { label: "Bottom 4", from: n - 3, to: n },
      ]
    : Array.from({ length: n }, (_, i) => ({ label: ordinal(i + 1), from: i + 1, to: i + 1 }));
  const chance = (o: OddsRow, g: (typeof groups)[number]) => sumPlaces(o, g.from, g.to);
  const top = Math.max(0, ...sorted.flatMap((o) => groups.map((g) => chance(o, g))));
  const mixOf = (p: number) => (top > 0 ? Math.pow(p / top, 0.85) : 0);
  const tone = (g: (typeof groups)[number]) => placeTone(g.from) ?? (g.to !== g.from ? placeTone(g.to) : undefined);
  return {
    kind: "heat",
    columns: groups.map((g) => ({ label: g.label, tone: tone(g) })),
    rowHeight: 20,
    big: !grouped,
    rows: sorted.map((o) => ({
      name: who(data, o.entryId),
      mine: o.entryId === myTeam,
      cells: groups.map((g) => {
        const p = chance(o, g);
        return { text: p === 0 ? "" : pct(p), mix: mixOf(p), tone: tone(g), tiny: p > 0 && p < 0.005 };
      }),
    })),
    note: grouped
      ? "Green are the prize places, red the forfeits. Darker is likelier. From 10,000 run-throughs of the rest of the season."
      : "Green are the prize places, red the forfeits. Darker is likelier. From 10,000 run-throughs of the rest of the season; a blank means it never happened.",
  };
}

/**
 * Everyone's chance of every finishing place, shaded green for prize places,
 * grey mid-table and red for forfeits. Rows run from likeliest to finish highest down.
 */
function PlaceGrid({ data, myTeam, sorted }: { data: LeagueData; myTeam: number | null; sorted: OddsRow[] }) {
  if (sorted.length === 0) return null;
  const places = sorted[0].places.map((_, i) => i + 1);
  // The strongest cell gets the full colour, so the grid reads the same early and late in the season.
  const top = Math.max(...sorted.flatMap((o) => o.places));
  const mixOf = (p: number) => (top > 0 ? Math.pow(p / top, 0.85) : 0);
  const last = lastFinishedEvent(data.league);
  const caption = `Everyone's chance of every finishing place after GW${last}: ${who(data, sorted[0].entryId)} ${pct(sorted[0].places[0])} for the title.`;
  return (
    <section>
      <SectionHead title="Every finishing place">
        <ShareButton
          what="everyone's chance of every finishing place"
          card={() =>
            sectionCard(data, {
              title: "Finishing places",
              subtitle: `Everyone's chances, grouped, after GW${last}`,
              blocks: [placeHeat(data, myTeam, sorted, true)],
              caption,
              file: `finishing-places-gw${last}`,
            })
          }
          full={() =>
            sectionCard(data, {
              title: "Finishing places",
              subtitle: `Everyone's chance of finishing in each place, after GW${last}`,
              wide: true,
              blocks: [placeHeat(data, myTeam, sorted)],
              caption,
              file: `finishing-places-gw${last}-full`,
            })
          }
        />
      </SectionHead>
      <p className="hint">Everyone's chance of ending up in each spot. The darker, the likelier.</p>
      <ScrollTable>
        <table className="data odds-heat">
          <thead>
            <tr>
              <th className="left">Manager</th>
              {places.map((n) => (
                <th
                  key={n}
                  className={`num${PRIZE_PLACES.has(n) ? " prize" : FORFEIT_PLACES.has(n) ? " forfeit" : ""}`}
                >
                  {ordinal(n)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((o) => (
              <tr key={o.entryId} className={o.entryId === myTeam ? "mine" : undefined}>
                <td className="left">
                  <Manager id={o.entryId} data={data} />
                </td>
                {o.places.map((p, i) => {
                  const mix = Math.round(mixOf(p) * 100);
                  const zone = PRIZE_PLACES.has(i + 1) ? " prize" : FORFEIT_PLACES.has(i + 1) ? " forfeit" : "";
                  const cls = (p === 0 ? "heat" : p < 0.005 ? "heat tiny" : mix >= 55 ? "heat hot" : "heat") + zone;
                  return (
                    <td key={i} className={cls} style={{ "--heat-mix": `${mix}%` } as CSSProperties}>
                      {p === 0 ? "" : pct(p)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      <p className="hint">Green headings are the prize places, red the forfeits. A blank means it didn't happen once in 10,000 runs.</p>
    </section>
  );
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}

/** The odds block on a manager's own page. */
export function ManagerOdds({ id, data }: { id: number; data: LeagueData }) {
  const odds = useOdds(data).find((o) => o.entryId === id);
  if (!odds) return null;
  return (
    <section>
      <h2>Season odds</h2>
      <div className="stat-row">
        <OddsStat label="Title" p={odds.places[0]} />
        <OddsStat label="Top 3" p={sumPlaces(odds, 1, 3)} />
        <OddsStat label="Bottom 4" p={sumPlaces(odds, 11, 14)} />
        <OddsStat label="Last" p={odds.places[13]} />
        {nextEventToPlay(data.league) !== null && <OddsStat label="Selfie next GW" p={odds.selfieNext} />}
        <OddsStat label="Cooking" p={odds.lowestWeek} />
      </div>
      <p className="hint">
        <a className="link" href="#/league/odds">How this works, and everyone's odds</a>
      </p>
    </section>
  );
}

function OddsStat({ label, p }: { label: string; p: number }) {
  return (
    <div className="stat">
      <span className="stat-value">{pct(p)}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
