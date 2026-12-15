import { SubNav } from "./bits";
import type { LeagueData } from "./data";
import { InjuriesView } from "./InjuriesView";
import { LuckView, RecordsView } from "./LeaguePage";
import { LineupsView } from "./LineupsView";
import { ScoringView } from "./ScoringView";

/** The deep dives: season-long numbers about everyone. New stat pages go here, so League stays short. */
export const STATS_VIEWS = [
  { id: "luck", label: "Luck", hint: "Who's been jammy, on fixtures and on expected points" },
  { id: "records", label: "Records", hint: "Streaks, and the highest and lowest scores" },
  { id: "scoring", label: "Scoring", hint: "Where everyone's points came from: goals, clean sheets, positions" },
  { id: "lineups", label: "Lineups", hint: "Points left on the bench, against the best XI you could have picked" },
  { id: "injuries", label: "Injuries", hint: "Who's missing players, now and all season" },
] as const;
export type StatsView = (typeof STATS_VIEWS)[number]["id"];

export function StatsPage({ data, myTeam, view }: { data: LeagueData; myTeam: number | null; view: StatsView }) {
  return (
    <>
      <SubNav page="stats" views={STATS_VIEWS} current={view} label="Stats sections" />
      {view === "luck" && <LuckView data={data} myTeam={myTeam} />}
      {view === "records" && <RecordsView data={data} myTeam={myTeam} />}
      {view === "scoring" && <ScoringView data={data} myTeam={myTeam} />}
      {view === "lineups" && <LineupsView data={data} myTeam={myTeam} />}
      {view === "injuries" && <InjuriesView data={data} myTeam={myTeam} />}
    </>
  );
}
