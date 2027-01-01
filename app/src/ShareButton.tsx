import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ShareCard, ShareNames } from "../../shared/share";
import type { LeagueData } from "./data";
import { shareImage } from "./share";

/** A club's shirt, served from our own address so it can be drawn on a picture. */
export const shirtUrl = (code: number, keeper: boolean) => `/api/shirt/${code}${keeper ? "_1" : ""}`;

/** The names and shirts a share card needs, from the league data. */
export function shareNames(data: LeagueData): ShareNames {
  return {
    league: data.league.league.name,
    managers: data.labels,
    teams: new Map([...data.entries].map(([id, e]) => [id, e.entry_name])),
    players: new Map([...data.players].map(([id, p]) => [id, p.name])),
    looks: new Map([...data.players].map(([id, p]) => [id, { src: shirtUrl(p.teamCode, p.position === "GKP"), club: p.team, position: p.position }])),
  };
}

/**
 * A small "Share" button that draws a picture (a match, a trade, a manager) and
 * opens a preview with Share and Save image. `card` only runs on tap, so the
 * picture is of the moment it was tapped and costs nothing until then. Never
 * put it inside a .fold-btn or a link. See docs/share-cards.md.
 */
export function ShareButton({
  card,
  full,
  pitch,
  pitchFirst,
  what,
  label = "Share",
}: {
  card: () => ShareCard;
  /** The same thing with nothing left out (every row and column, often a wide picture). Offered next to the phone-sized one. */
  full?: () => ShareCard;
  /** A match drawn as both teams on a pitch. */
  pitch?: () => ShareCard;
  /** Asked on tap: true to start on the pitch, because that's what they're looking at. */
  pitchFirst?: () => boolean;
  what: string;
  label?: string;
}) {
  const [shown, setShown] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setShown(false);
    button.current?.focus();
  }, []);
  return (
    <>
      <button
        ref={button}
        type="button"
        className="share-btn"
        onClick={() => setShown(true)}
        aria-haspopup="dialog"
        aria-label={`Share a picture of ${what}`}
      >
        <ShareIcon />
        {label}
      </button>
      {/* Drawn on the page itself, so it covers the sticky tabs rather than sitting under them. */}
      {shown && createPortal(<ShareSheet card={card} full={full} pitch={pitch} pitchFirst={pitchFirst} onClose={close} />, document.body)}
    </>
  );
}

/**
 * "Share this page": one wide picture of everything on a page, for pages made
 * of several sections (League > Records, Scoring, Odds; Moves > Trades). Sits
 * at the top on the right, above the first section's own Share button.
 */
export function PageShare({ card, full, what }: { card: () => ShareCard; full?: () => ShareCard; what: string }) {
  return (
    // Its own row with a line of words, ruled off from the first section, so it doesn't read as a second copy of that section's Share.
    <div className="page-share">
      <span className="hint">Everything on this page as one picture</span>
      <ShareButton card={card} full={full} what={what} label="Share page" />
    </div>
  );
}

type Picture = { status: "drawing" } | { status: "error" } | { status: "ready"; url: string; file: File; canShare: boolean };

/**
 * The preview: the picture, then Share (phones, where the browser can share
 * files) and Save image. Drawing happens first so that Share runs straight
 * from its own tap, which iPhones insist on.
 */
type Size = "phone" | "full" | "pitch";
const SIZES: [Size, string][] = [
  ["phone", "Phone size"],
  ["full", "Full data"],
  ["pitch", "Pitch"],
];
const SIZE_KEY = "share-size";

/** Which size the last picture was, so someone who always wants the full data gets it first. */
function savedSize(): Size {
  try {
    const saved = localStorage.getItem(SIZE_KEY);
    return SIZES.find(([s]) => s === saved)?.[0] ?? "phone";
  } catch {
    return "phone";
  }
}

function ShareSheet({
  card: phone,
  full,
  pitch,
  pitchFirst,
  onClose,
}: {
  card: () => ShareCard;
  full?: () => ShareCard;
  pitch?: () => ShareCard;
  pitchFirst?: () => boolean;
  onClose: () => void;
}) {
  // Kept from the moment of the tap, so a live page updating underneath doesn't redraw the picture.
  const [make] = useState(() => ({ phone, full, pitch }));
  const [size, setSize] = useState<Size>(() => {
    const first = pitch && pitchFirst?.() ? "pitch" : savedSize();
    return make[first] ? first : "phone";
  });
  const card = useMemo(() => (make[size] ?? make.phone)(), [size, make]);
  const pickSize = (s: Size) => {
    setSize(s);
    try {
      localStorage.setItem(SIZE_KEY, s);
    } catch {
      // Private browsing: just don't remember.
    }
  };
  const [picture, setPicture] = useState<Picture>({ status: "drawing" });
  const [problem, setProblem] = useState<string | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    setPicture({ status: "drawing" });
    let cancelled = false;
    let url: string | null = null;
    shareImage(card).then(
      (blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        const file = new File([blob], `${card.file}.png`, { type: "image/png" });
        setPicture({ status: "ready", url, file, canShare: canShareFiles(file) });
      },
      () => !cancelled && setPicture({ status: "error" }),
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [card]);

  const share = async (file: File) => {
    setProblem(null);
    try {
      await navigator.share({ files: [file], text: card.caption });
    } catch (e) {
      // Closing the share sheet without picking anyone isn't a problem.
      if ((e as Error)?.name === "AbortError") return;
      setProblem("Sharing didn't work. Save the image instead, then share it from your photos.");
    }
  };

  return (
    // Clicks stay in here, so they never reach whatever card the button sits on.
    <div className="share-sheet" role="dialog" aria-modal="true" aria-label="Share a picture" onClick={(e) => e.stopPropagation()}>
      <div className="share-sheet-inner">
        <div className="share-sheet-bar">
          <strong>Share a picture</strong>
          <button ref={closeBtn} type="button" className="link share-close" onClick={onClose}>
            Close
          </button>
        </div>
        {(make.full || make.pitch) && (
          <div className="chips share-size" role="radiogroup" aria-label="Picture size">
            {SIZES.filter(([s]) => make[s]).map(([s, text]) => (
              <button key={s} type="button" role="radio" aria-checked={size === s} className={size === s ? "chip-btn active" : "chip-btn"} onClick={() => pickSize(s)}>
                {text}
              </button>
            ))}
          </div>
        )}
        {size === "full" && <p className="hint share-size-hint">Everything, nothing cut. Bigger, so zoom in to read it on a phone.</p>}
        <div className="share-preview">
          {picture.status === "drawing" && <p className="hint">Drawing the picture…</p>}
          {picture.status === "error" && <p className="notice error">Couldn't draw the picture on this browser.</p>}
          {picture.status === "ready" && <img src={picture.url} alt={card.caption} />}
        </div>
        {picture.status === "ready" && (
          <>
            <div className="share-actions">
              {picture.canShare && (
                <button type="button" className="share-action" onClick={() => share(picture.file)}>
                  <ShareIcon />
                  Share
                </button>
              )}
              <a className="share-action" href={picture.url} download={picture.file.name}>
                Save image
              </a>
            </div>
            {problem && <p className="notice error">{problem}</p>}
            <p className="hint">You can also press and hold the picture to copy or save it.</p>
          </>
        )}
      </div>
    </div>
  );
}

/** Phones (and some computers) can hand a picture to other apps; most desktop browsers can't. */
function canShareFiles(file: File): boolean {
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** A box with an arrow out of the top: the usual "share" sign. */
function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="share-icon">
      <path
        d="M12 3v12M7.5 7.5 12 3l4.5 4.5M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
