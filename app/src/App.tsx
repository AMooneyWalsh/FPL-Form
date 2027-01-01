import { useEffect, useState } from "react";
import { countdown, upcomingDeadlines, type DeadlineKind } from "../../shared/deadlines";
import { useLeagueData, type LeagueData } from "./data";
import { MissingWeeks, Updated } from "./bits";
import { DRAFT_VIEWS, DraftPage } from "./DraftPage";
import { deadlineTime, timeAgo } from "./format";
import { useMyTeam } from "./myTeam";
import { LEAGUE_VIEWS, LeaguePage } from "./LeaguePage";
import { LIVE_VIEWS, LivePage } from "./LivePage";
import { ManagerPage } from "./ManagerPage";
import { SearchButton } from "./Search";
import { Styleguide } from "./Styleguide";
import { PlayerPage } from "./PlayersPage";
import { MOVES_VIEWS, MovesPage } from "./MovesPage";
import { MenuButton, SITE, type PageId } from "./SiteMenu";
import { STATS_VIEWS, StatsPage } from "./StatsPage";

const PAGES = SITE;
/** Pages without a tab of their own, reached by tapping a name. */
type DetailId = "player" | "manager" | "styleguide";
interface Route {
  /** undefined = no link given, so App picks the landing page (Live while games are on, else League). */
  page: PageId | DetailId | undefined;
  /** The part after the page, e.g. "luck" in #/league/luck. Each page checks its own. */
  sub: string | undefined;
}

function routeFromHash(): Route {
  // Settings after a "?" (e.g. #/league/h2h?a=1&b=2) are read by the page itself, via hashParams.
  const [first, second] = window.location.hash.replace(/^#\/?/, "").split("?")[0].split("/");
  // Old links (#/table, #/trades, #/waivers, #/players) still work.
  if (first === "table") return { page: "league", sub: "table" };
  if (first === "trades" || first === "waivers" || first === "players") return { page: "moves", sub: first };
  // Luck, Records, Scoring and Injuries moved from League to Stats (Dec 2026).
  if (first === "league" && STATS_VIEWS.some((v) => v.id === second)) return { page: "stats", sub: second };
  if (first === "player" || first === "manager" || first === "styleguide") return { page: first, sub: second };
  const page = PAGES.find((p) => p.id === first)?.id;
  return { page, sub: second };
}

/** Page changes this visit, so Back only steps back within the site. */
let moves = 0;

function useRoute(): Route {
  const [page, setPage] = useState<Route>(routeFromHash);
  useEffect(() => {
    const onChange = () => {
      moves++;
      setPage(routeFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return page;
}

export function App() {
  const data = useLeagueData();
  const route = useRoute();
  const ready = data.status === "ready" ? data.value : null;
  const { sub } = route;
  const page: PageId | DetailId = route.page ?? (ready?.inProgress ? "live" : "league");
  const detail = page === "player" || page === "manager" || page === "styleguide";
  const { myTeam, decided, setMyTeam } = useMyTeam(ready ? [...ready.entries.keys()] : undefined);

  useEffect(() => {
    document.title = pageTitle(page, sub, ready);
  }, [page, sub, ready]);

  return (
    <div className="page">
      <header className="masthead">
        <div className="masthead-row">
          <Logo />
          <div className="masthead-name">
            {ready && <p className="sub">{headline(ready)}</p>}
            <h1>{ready?.league.league.name ?? "Drafty In Here"}</h1>
          </div>
          {ready && (
            <div className="masthead-tools">
              <MenuButton page={page} sub={sub} />
              <SearchButton data={ready} />
              {decided && <TeamPicker data={ready} value={myTeam} onChange={setMyTeam} compact />}
            </div>
          )}
        </div>
        {ready && <DeadlineBanner data={ready} />}
      </header>
      <nav className="tabs" aria-label="Pages">
        {PAGES.map((p) => (
          <a
            key={p.id}
            href={`#/${p.id}`}
            className={p.id === page ? "active" : undefined}
            aria-current={p.id === page ? "page" : undefined}
          >
            {p.label}
            {p.id === "live" && ready?.inProgress && <span className="live-dot" aria-label="games on" />}
          </a>
        ))}
      </nav>

      <main>
        {data.status === "loading" && <p className="notice">Loading the league…</p>}
        {data.status === "error" && (
          <div className="notice error">
            <p>Couldn't load the league. {data.message}</p>
            <button className="chip-btn" onClick={() => window.location.reload()}>
              Try again
            </button>
          </div>
        )}
        {ready && (
          <>
            {!decided && (
              <div className="card welcome">
                <h2>Which team is yours?</h2>
                <p className="hint">
                  Pick your team and the site will highlight you everywhere. It's only saved on this device.
                </p>
                <TeamPicker data={ready} value={null} onChange={setMyTeam} />
                <button className="link small-link" onClick={() => setMyTeam(null)}>
                  I'm just having a look
                </button>
              </div>
            )}
            {ready.stale && (
              <p className="notice warn">
                We can't reach FPL right now, so some of this is an older copy (from {timeAgo(ready.fetchedAt)}).
              </p>
            )}
            <MissingWeeks weeks={ready.missingGameweeks} />
            {detail && <BackLink />}
            {page === "player" && <PlayerPage id={Number(sub)} data={ready} myTeam={myTeam} />}
            {page === "manager" && <ManagerPage id={Number(sub)} data={ready} myTeam={myTeam} />}
            {page === "styleguide" && <Styleguide data={ready} myTeam={myTeam} />}
            {page === "moves" && (
              <MovesPage data={ready} myTeam={myTeam} view={MOVES_VIEWS.find((v) => v.id === sub)?.id ?? "trades"} />
            )}
            {page === "draft" && (
              <DraftPage data={ready} myTeam={myTeam} view={DRAFT_VIEWS.find((v) => v.id === sub)?.id ?? "grades"} />
            )}
            {page === "stats" && (
              <StatsPage data={ready} myTeam={myTeam} view={STATS_VIEWS.find((v) => v.id === sub)?.id ?? "luck"} />
            )}
            {page === "league" && (
              <LeaguePage data={ready} myTeam={myTeam} view={LEAGUE_VIEWS.find((v) => v.id === sub)?.id ?? "table"} />
            )}
            {page === "live" && (
              <LivePage data={ready} myTeam={myTeam} view={LIVE_VIEWS.find((v) => v.id === sub)?.id ?? "matches"} />
            )}
            {/* Live has its own, as the scores are fresher than everything else. */}
            {page !== "live" && <Updated at={ready.fetchedAt} />}
          </>
        )}
      </main>
    </div>
  );
}

/** The same mark as the app icon and the share pictures (app/public/favicon.svg). */
function Logo() {
  return (
    <svg className="logo" viewBox="14 10 42 46" aria-hidden="true">
      <path d="M19 15h13c10.5 0 17 6.6 17 17s-6.5 17-17 17H19z" className="logo-d" />
      <circle cx="47" cy="47" r="7" className="logo-ball" />
    </svg>
  );
}

/** What the browser tab, history and bookmarks call each page. */
function pageTitle(page: PageId | DetailId, sub: string | undefined, data: LeagueData | null): string {
  const site = "Drafty In Here";
  if (!data) return site;
  const tab = PAGES.find((p) => p.id === page);
  const name = tab
    ? (tab.views.find((v) => v.id === sub) ?? tab.views[0]).label
    : page === "player"
      ? data.players.get(Number(sub))?.name
      : page === "manager"
        ? data.labels.get(Number(sub))
        : undefined;
  if (!name) return site;
  return tab && name !== tab.label ? `${name} · ${tab.label} · ${site}` : `${name} · ${site}`;
}

// Trades close with waivers in this league (see shared/deadlines.ts), so they share a slot.
const DEADLINE_LABELS: Record<DeadlineKind, string> = { trades: "Trades", waivers: "Trades & waivers", team: "Team deadline" };

/**
 * The next gameweek's deadlines, in the viewer's own time zone: the ones still
 * to come side by side, with a countdown to the first.
 */
function DeadlineBanner({ data }: { data: LeagueData }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const up = upcomingDeadlines(data.deadlines, now);
  if (!up) return null;
  const left = up.items.filter((d) => !d.passed);
  return (
    <section className="deadlines" aria-label={`Gameweek ${up.event} deadlines`}>
      <span className="dl-gw">GW{up.event}</span>
      {left.map((d) => (
        <div key={d.kind} className="dl">
          <span className="dl-label">{DEADLINE_LABELS[d.kind]}</span>
          <span className="dl-time">{deadlineTime(d.at, now)}</span>
        </div>
      ))}
      <span className="dl-in">{countdown(left[0].at, now)}</span>
    </section>
  );
}

/** Back to wherever they tapped the name, or the home page if they arrived by a shared link. */
function BackLink() {
  return (
    <a
      className="link back-link"
      href="#/"
      onClick={(e) => {
        if (moves > 0) {
          e.preventDefault();
          window.history.back();
        }
      }}
    >
      ← Back
    </a>
  );
}

function headline(data: LeagueData): string {
  const gw = data.game.current_event;
  if (gw < 1) return "Pre-season";
  return data.inProgress ? `Gameweek ${gw}` : `After GW${gw}`;
}

function TeamPicker({
  data,
  value,
  onChange,
  compact,
}: {
  data: LeagueData;
  value: number | null;
  onChange: (id: number | null) => void;
  compact?: boolean;
}) {
  return (
    <label className={compact ? "team-picker compact" : "team-picker"}>
      <span className={compact ? "sr-only" : "picker-label"}>My team</span>
      <select
        className="select"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      >
        <option value="">{compact ? "Just looking" : "Choose your team…"}</option>
        {[...data.entries.values()]
          .sort((a, b) => (data.labels.get(a.entry_id) ?? "").localeCompare(data.labels.get(b.entry_id) ?? ""))
          .map((e) => (
            <option key={e.entry_id} value={e.entry_id}>
              {compact ? data.labels.get(e.entry_id) : `${data.labels.get(e.entry_id)} · ${e.entry_name}`}
            </option>
          ))}
      </select>
    </label>
  );
}
