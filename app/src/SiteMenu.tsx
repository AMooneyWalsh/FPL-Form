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
      </nav>
    </div>
  );
}
