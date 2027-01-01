import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Player } from "../../shared/types";
import { isOut, type FixtureRunItem } from "../../shared/waivers";
import type { LeagueData } from "./data";
import { timeAgo } from "./format";

/** Someone FPL has only just added: our list of players refreshes hourly. */
export const NEW_PLAYER = "New player";

export function PlayerName({ id, data, detail = true }: { id: number; data: LeagueData; detail?: boolean }) {
  const p = data.players.get(id);
  if (!p) return <span>{NEW_PLAYER}</span>;
  return (
    <a className="player" href={`#/player/${id}`}>
      {p.name}
      <InjuryFlag p={p} />
      {detail && (
        <span className="player-meta">
          {" "}
          {p.team} {p.position}
        </span>
      )}
    </a>
  );
}

/** A small "Out" / "75%" tag for injured, suspended or doubtful players. News shows on hover. */
export function InjuryFlag({ p }: { p: Player }) {
  if (p.status === "a" || !p.status) return null;
  const out = isOut(p);
  const text = out ? (p.status === "s" ? "Ban" : "Out") : p.chanceNext !== null ? `${p.chanceNext}%` : "Doubt";
  return (
    <Tag tone={out ? "bad" : "warn"} title={p.news || undefined} className="flag">
      {text}
    </Tag>
  );
}

/** A player's next few fixtures, "ARS (H)", coloured by FPL's difficulty: green easy, red hard. */
export function FixtureChips({ run, clubs }: { run: FixtureRunItem[]; clubs: Map<number, string> }) {
  if (run.length === 0) return null;
  return (
    <div>
      {run.map((f) => (
        <span key={`${f.event}-${f.opponent}`} className={`fdr fdr-${f.difficulty}`} title={`Gameweek ${f.event}`}>
          {clubs.get(f.opponent) ?? "?"} ({f.home ? "H" : "A"})
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- design system pieces
// See docs/design-system.md, and #/styleguide for all of them on one page.

export type TagTone = "good" | "warn" | "bad" | "neutral" | "mine" | "live";

/** A small status label: "Out", "75%", "Starting", "Live". The tone says what it means, not what colour it is. */
export function Tag({
  tone,
  children,
  title,
  className,
}: {
  tone: TagTone;
  children: ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <span className={`tag tag-${tone}${className ? ` ${className}` : ""}`} title={title}>
      {children}
    </span>
  );
}

export interface StatRank {
  text: string;
  /** Green for the good end of the league, red for the bad end, grey otherwise. */
  tone: "good" | "bad" | "meh";
}

/** One number in a tile, e.g. "1st / Position", with an optional league rank under it. Use inside a .stat-row. */
export function StatTile({ label, value, rank }: { label: string; value: string; rank?: StatRank }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
      {rank && <span className={`stat-rank ${rank.tone}`}>{rank.text}</span>}
    </div>
  );
}

/**
 * Two to four ways of looking at the same thing, as one slim switch with a
 * thumb that slides to the chosen one. For views within a card; use SubNav for
 * sections of a page and .chips for filters.
 */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; label: string }) {
  const at = options.findIndex((o) => o.id === value);
  return (
    <div className="segmented" role="group" aria-label={label}>
      <span className="segmented-thumb" aria-hidden="true" style={{ width: `${100 / options.length}%`, transform: `translateX(${at * 100}%)` }} />
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A section title with its controls (a Show filter, a picker, a Live tag) on the right. */
export function SectionHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/**
 * "On this page": a row of chips at the top of a long page that jump to each
 * section. It reads the section headings from the page itself, so it stays in
 * step as sections are added or appear once data loads. Hidden when there are
 * fewer than three.
 */
export function OnThisPage() {
  const ref = useRef<HTMLElement>(null);
  const [heads, setHeads] = useState<{ title: string; el: HTMLElement }[]>([]);
  // Before the page is painted, so the buttons don't push everything down a moment later.
  useLayoutEffect(() => {
    const page = ref.current?.parentElement;
    if (!page) return;
    const read = () => {
      const found = [...page.querySelectorAll<HTMLElement>("section h2")]
        .filter((h) => !h.closest("nav, .share-sheet"))
        .map((h) => ({ title: h.textContent?.trim() ?? "", el: (h.closest("section") as HTMLElement) ?? h }))
        .filter((h) => h.title);
      setHeads((old) => (old.map((h) => h.title).join("|") === found.map((h) => h.title).join("|") ? old : found));
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(page, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return (
    <nav ref={ref} className="on-this-page" aria-label="On this page">
      {heads.length >= 3 && (
        <>
          <span className="hint">On this page</span>
          <div className="chips small">
            {heads.map((h) => (
              <button key={h.title} type="button" className="chip-btn" onClick={() => h.el.scrollIntoView({ behavior: "smooth", block: "start" })}>
                {h.title}
              </button>
            ))}
          </div>
        </>
      )}
    </nav>
  );
}

/** A titled group that folds away, e.g. one gameweek of waiver battles. `open` is only where it starts. */
export function FoldSection({
  title,
  count,
  open,
  children,
}: {
  title: string;
  count?: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="fold-section" open={open}>
      <summary>
        <span className="fold-section-title">{title}</span>
        {count && <span className="muted">{count}</span>}
      </summary>
      {children}
    </details>
  );
}

/** "How this works": the explanation of a number, folded away until someone asks for it. */
export function Explainer({ children, label = "How this works" }: { children: ReactNode; label?: string }) {
  return (
    <details className="explainer">
      <summary>{label}</summary>
      <div className="explainer-body">{children}</div>
    </details>
  );
}

export function Manager({ id, data, mine }: { id: number; data: LeagueData; mine?: number | null }) {
  return (
    <a className={id === mine ? "mgr mine-name" : "mgr"} href={`#/manager/${id}`}>
      {data.labels.get(id) ?? "Someone"}
    </a>
  );
}

export function Pts({ n, signed = false }: { n: number; signed?: boolean }) {
  const text = signed && n > 0 ? `+${n}` : String(n);
  return <span className={signed ? (n > 0 ? "pts-pos" : n < 0 ? "pts-neg" : "") : undefined}>{text}</span>;
}

/**
 * Lower case without accents or punctuation, so "odegaard" finds Ødegaard,
 * "oreilly" finds O'Reilly and "b fernandes" finds B.Fernandes.
 */
export function foldText(s: string): string {
  return s
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/ß/g, "ss")
    .replace(/[łđ]/g, (c) => (c === "ł" ? "l" : "d"))
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/['’‘`´]/g, "")
    .replace(/[.\-\s]+/g, " ")
    .trim();
}

export function playerSearchText(p: Player): string {
  return foldText(`${p.name} ${p.fullName} ${p.team}`);
}

/** Gameweeks that wouldn't load, so aren't in the totals below. */
export function MissingWeeks({ weeks }: { weeks: number[] }) {
  if (weeks.length === 0) return null;
  return (
    <p className="notice warn">
      Couldn't load {weeks.map((n) => `GW${n}`).join(", ")} just now, so some numbers leave {weeks.length === 1 ? "it" : "them"} out. Trying
      again in the background.
    </p>
  );
}

/** "Updated 2 minutes ago" at the foot of a page. */
export function Updated({ at }: { at: string }) {
  return (
    <footer className="footer-row">
      <span className="updated">Updated {timeAgo(at)}</span>
    </footer>
  );
}

/** Every word typed is in there somewhere, in any order: "bruno fernandes" finds B.Fernandes. `text` is already folded. */
export function matchesSearch(text: string, query: string): boolean {
  const words = foldText(query).split(" ").filter(Boolean);
  return words.length > 0 && words.every((w) => text.includes(w));
}

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

/**
 * Everything a menu or search laid over the page should do: Escape and Back
 * close it, Tab stays inside, the page behind doesn't scroll, and closing it
 * puts you back on the button you opened it with. Put the ref on the sheet.
 */
export function useSheet<T extends HTMLElement>(onClose: () => void): RefObject<T | null> {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const shut = () => close.current();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return shut();
      if (e.key !== "Tab" || !ref.current) return;
      const all = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      const [first, last] = [all[0], all.at(-1)];
      const inside = ref.current.contains(document.activeElement);
      if (!inside || (e.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", shut);
    return () => {
      document.body.style.overflow = scroll;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", shut);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);
  return ref;
}

const SHOW_KEY = "showManager";

/** The manager picked in a "Show" filter. Shared by every page and kept for this visit,
 * so picking Ben on Trades still shows Ben on Waivers. null = everyone. */
export function useShownManager(): [number | null, (id: number | null) => void] {
  const [who, setWho] = useState<number | null>(() => {
    try {
      const v = window.sessionStorage.getItem(SHOW_KEY);
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  });
  // Stable, so pages can use it in effects.
  const set = useCallback((id: number | null) => {
    setWho(id);
    try {
      window.sessionStorage.setItem(SHOW_KEY, id === null ? "" : String(id));
    } catch {
      // Private browsing: still works on this page.
    }
  }, []);
  return [who, set];
}

/** "Show: Everyone / Me / any manager" filter for long lists. null = everyone. */
export function ShowFilter({
  data,
  value,
  onChange,
  myTeam,
}: {
  data: LeagueData;
  value: number | null;
  onChange: (id: number | null) => void;
  myTeam: number | null;
}) {
  const others = [...data.entries.keys()]
    .filter((id) => id !== myTeam)
    .sort((a, b) => (data.labels.get(a) ?? "").localeCompare(data.labels.get(b) ?? ""));
  return (
    <label className="show-filter">
      <span className="picker-label">Show</span>
      <select
        className="select"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      >
        <option value="">Everyone</option>
        {myTeam !== null && <option value={myTeam}>Me ({data.labels.get(myTeam)})</option>}
        {others.map((id) => (
          <option key={id} value={id}>
            {data.labels.get(id)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** "You haven't…" or "Ben hasn't…" */
export function nobody(data: LeagueData, who: number, myTeam: number | null, action: string): string {
  return who === myTeam ? `You haven't ${action} yet.` : `${data.labels.get(who)} hasn't ${action} yet.`;
}

/** The chip menu under the top tabs (e.g. League: Table / Form / ...). Stays on screen while scrolling. */
export function SubNav({
  page,
  views,
  current,
  label,
  query = "",
}: {
  page: string;
  views: readonly { id: string; label: string }[];
  current: string;
  label: string;
  /** Carried from one view to the next, e.g. "?gw=10". */
  query?: string;
}) {
  const active = useRef<HTMLAnchorElement>(null);
  const [bar, more, measure] = useScrollEdges<HTMLElement>();
  // On a phone the menu can be wider than the screen, so bring the current one to the middle.
  useEffect(() => {
    const el = active.current;
    const nav = bar.current;
    if (el && nav) nav.scrollLeft = el.offsetLeft - nav.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2;
    measure();
  }, [current]);
  return (
    <div className={`subnav-wrap${edgeClasses(more)}`}>
      <nav ref={bar} className="chips subnav" aria-label={label} onScroll={measure}>
        {views.map((v) => (
          <a
            key={v.id}
            ref={v.id === current ? active : undefined}
            href={`#/${page}/${v.id}${query}`}
            className={v.id === current ? "chip-btn active" : "chip-btn"}
            aria-current={v.id === current ? "page" : undefined}
          >
            {v.label}
          </a>
        ))}
      </nav>
    </div>
  );
}

/**
 * Whether something that scrolls sideways has more past its left or right
 * edge, so it can fade that edge. Re-measures on scroll, resize and render.
 */
function useScrollEdges<T extends HTMLElement>(): [RefObject<T | null>, Edges, () => void] {
  const ref = useRef<T>(null);
  const [more, setMore] = useState<Edges>({ left: false, right: false });
  const measure = () => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  };
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  });
  return [ref, more, measure];
}

interface Edges {
  left: boolean;
  right: boolean;
}

function edgeClasses(more: Edges): string {
  return `${more.left ? " more-left" : ""}${more.right ? " more-right" : ""}`;
}

/**
 * Every data table goes in one of these. On a phone it scrolls sideways with
 * the first column frozen, so put who the row is about (and their place or
 * number, as a RowNo) first, then the most important number, then the rest.
 * Never hide columns on small screens.
 */
export function ScrollTable({ children }: { children: ReactNode }) {
  const [ref, more, measure] = useScrollEdges<HTMLDivElement>();
  return (
    <div className={`scroll-table${edgeClasses(more)}`}>
      <div ref={ref} className="table-wrap" onScroll={measure}>
        {children}
      </div>
      {/* The fade alone is easy to miss, so say it until they've scrolled. */}
      {more.right && !more.left && (
        <p className="scroll-hint" aria-hidden="true">
          Swipe the table for more columns →
        </p>
      )}
    </div>
  );
}

/** A place or pick number at the start of a frozen first cell: "1", "3rd", "#35". */
export function RowNo({ children }: { children: ReactNode }) {
  return <span className="row-no">{children}</span>;
}

/** Settings carried in the link after a "?", e.g. a=1412 in #/league/h2h?a=1412&b=72619. */
export function hashParams(): URLSearchParams {
  return new URLSearchParams(window.location.hash.split("?")[1] ?? "");
}

/**
 * Updates the settings in the link without moving the page, so a pick can be
 * shared by copying the address. Doesn't fire hashchange (no scroll to top).
 * Empty or null values are left out.
 */
export function replaceHashParams(values: Record<string, string | number | null | undefined>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined && v !== "") params.set(k, String(v));
  const base = window.location.hash.split("?")[0] || "#/";
  const query = params.toString();
  window.history.replaceState(window.history.state, "", query ? `${base}?${query}` : base);
}

/** A dropdown of managers, A to Z, for picking one (compare with, head to head). Long lists use ShowFilter instead. */
export function ManagerSelect({
  data,
  value,
  onChange,
  placeholder,
  exclude,
  label = "Manager",
}: {
  data: LeagueData;
  value: number | null;
  onChange: (id: number | null) => void;
  placeholder?: string;
  exclude?: number | null;
  label?: string;
}) {
  const options = [...data.entries.keys()]
    .filter((id) => id !== exclude)
    .sort((x, y) => (data.labels.get(x) ?? "").localeCompare(data.labels.get(y) ?? ""));
  return (
    <select
      className="select"
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((id) => (
        <option key={id} value={id}>
          {data.labels.get(id)}
        </option>
      ))}
    </select>
  );
}

/**
 * "‹ Gameweek 6 ›": step through gameweeks from `min` to `max`. Away from
 * `home` (usually the latest), a link jumps back to it.
 */
export function GameweekPicker({
  event,
  min = 1,
  max,
  home,
  onPick,
}: {
  event: number;
  min?: number;
  max: number;
  home: number;
  onPick: (n: number) => void;
}) {
  return (
    <div className="gw-picker">
      <button
        type="button"
        className="gw-step"
        onClick={() => onPick(event - 1)}
        disabled={event <= min}
        aria-label="Previous gameweek"
      >
        ‹
      </button>
      <div className="gw-picker-mid">
        <strong>Gameweek {event}</strong>
        {event !== home && (
          <button type="button" className="link" onClick={() => onPick(home)}>
            Back to gameweek {home}
          </button>
        )}
      </div>
      <button
        type="button"
        className="gw-step"
        onClick={() => onPick(event + 1)}
        disabled={event >= max}
        aria-label="Next gameweek"
      >
        ›
      </button>
    </div>
  );
}
