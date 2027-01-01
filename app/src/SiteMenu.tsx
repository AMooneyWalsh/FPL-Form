import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DRAFT_VIEWS } from "./DraftPage";
import { LEAGUE_VIEWS } from "./LeaguePage";
import { LIVE_VIEWS } from "./LivePage";
import { MOVES_VIEWS } from "./MovesPage";
import { STATS_VIEWS } from "./StatsPage";

/** Every tab and its sections, in menu order. The tabs and the side menu both read this. */
export const SITE = [
  { id: "live", label: "Live", views: LIVE_VIEWS },
  { id: "league", label: "League", views: LEAGUE_VIEWS },
  { id: "stats", label: "Stats", views: STATS_VIEWS },
  { id: "moves", label: "Moves", views: MOVES_VIEWS },
  { id: "draft", label: "Draft", views: DRAFT_VIEWS },
] as const;
export type PageId = (typeof SITE)[number]["id"];

/**
 * What's new on the site, newest first, at the top of the menu so the league
 * finds new things. Add a line whenever something people would notice ships;
 * only the first few are shown.
 */
export const WHATS_NEW: { date: string; text: string; href?: string }[] = [
  { date: "1 Jan", text: "New share pictures, a pitch to share, and one picture for the whole gameweek", href: "#/live/matches" },
  { date: "1 Jan", text: "Expected v actual points on live and past matches, and links to every player's page", href: "#/live/matches" },
  { date: "1 Jan", text: "Open a predicted match to see every player's expected points", href: "#/live/matches" },
  { date: "1 Jan", text: "Predictions now allow for minutes and how hard the fixture is", href: "#/live/matches" },
  { date: "31 Dec", text: "Predicted scores and winners for the next gameweek, with pictures to share", href: "#/live/matches" },
  { date: "21 Dec", text: "Follow any team up and down the table, week by week", href: "#/league/table" },
  { date: "21 Dec", text: "Form table for any run of gameweeks", href: "#/league/form" },
  { date: "15 Dec", text: "Live win chance on every match", href: "#/live/matches" },
  { date: "15 Dec", text: "Lineups: points left on the bench, and the bench blunders", href: "#/stats/lineups" },
  { date: "15 Dec", text: "Add the site to your home screen for an app icon. Plus jump links on long pages and tidier tables and charts." },
  { date: "14 Dec", text: "Share pictures come in phone size or with the full data", href: "#/stats/scoring" },
  { date: "14 Dec", text: "New Stats tab, and this menu", href: "#/stats/luck" },
  { date: "14 Dec", text: "Expected points luck, and an Injuries page", href: "#/stats/injuries" },
  { date: "14 Dec", text: "Points by action and by position", href: "#/stats/scoring" },
  { date: "Dec", text: "Season tracker: your path to a prize or a forfeit", href: "#/league/odds" },
];

/** How many "What's new" lines the menu shows. */
const NEW_SHOWN = 4;

/**
 * The ☰ button in the header: a list of every page on the site with a line on
 * what each is for, so people find the ones they didn't know about. The tabs
 * stay the quick way round; this is the map.
 */
export function MenuButton({ page, sub }: { page: string; sub: string | undefined }) {
  const [open, setOpen] = useState(false);
  // Close whenever the page changes, however it changed.
  useEffect(() => setOpen(false), [page, sub]);
  return (
    <>
      <button type="button" className="search-btn" onClick={() => setOpen(true)} aria-label="Menu: every page on the site" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </button>
      {open && createPortal(<MenuSheet page={page} sub={sub} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function MenuSheet({ page, sub, onClose }: { page: string; sub: string | undefined; onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    // Picking a page changes the link; close then.
    window.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", onClose);
    };
  }, [onClose]);
  return (
    <div className="menu-backdrop" onClick={onClose}>
      <nav className="menu-sheet" aria-label="Every page" onClick={(e) => e.stopPropagation()}>
        <div className="menu-head">
          <h2>Every page</h2>
          <button ref={closeBtn} type="button" className="link menu-close" onClick={onClose}>
            Close
          </button>
        </div>
        <section className="menu-group menu-new">
          <h3>What's new</h3>
          <ul className="plain">
            {WHATS_NEW.slice(0, NEW_SHOWN).map((n) => (
              <li key={n.text}>
                <span className="menu-new-date">{n.date}</span>{" "}
                {n.href ? (
                  <a href={n.href} onClick={onClose}>
                    {n.text}
                  </a>
                ) : (
                  n.text
                )}
              </li>
            ))}
          </ul>
        </section>
        {SITE.map((p) => (
          <section key={p.id} className="menu-group">
            <h3>{p.label}</h3>
            <ul className="plain">
              {p.views.map((v, i) => {
                const current = p.id === page && (sub === v.id || (!sub && i === 0));
                return (
                  <li key={v.id}>
                    <a href={`#/${p.id}/${v.id}`} className={current ? "menu-item current" : "menu-item"} onClick={onClose} aria-current={current ? "page" : undefined}>
                      <span className="menu-label">{v.label}</span>
                      <span className="menu-hint">{v.hint}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <p className="hint menu-foot">
          Tap a manager or player name anywhere for their own page, or use the search.
        </p>
        <p className="hint">
          On a phone, add this site to your home screen (Share, then "Add to Home Screen" on an iPhone) and it opens like an app.
        </p>
      </nav>
    </div>
  );
}
