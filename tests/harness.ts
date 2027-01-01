import { test as base, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { SECURITY_HEADERS } from "../shared/headers";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

/** One saved /api answer. Deliberately loose: scenarios poke at any part of it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Body = any;
/** /api path with "/" as "_" (e.g. live_19) to what it answers. */
export type Answers = Record<string, Body>;

/** The whole league as it was on 1 January 2027, 22:15: gameweek 19 on, one match of ten finished. */
const SAVED: Answers = JSON.parse(
  gunzipSync(readFileSync(fileURLToPath(new URL("./data/league.json.gz", import.meta.url)))).toString("utf8"),
);
export const NOW = "2027-01-01T22:20:00Z";
export const ME = 1412;

/** A fresh copy of a saved answer, safe to change. */
export const saved = (name: string): Body => structuredClone(SAVED[name]);
export const has = (name: string) => name in SAVED;

export interface Scene {
  /** What's different from the saved data. */
  answers?: Answers;
  /** For anything not listed or saved. */
  fallback?: (name: string) => Body | undefined;
  now?: string;
}

/** Every page on the site. */
export const PAGES = [
  ..."matches table bonus fixtures".split(" ").map((v) => `live/${v}`),
  ..."table power recap form h2h odds".split(" ").map((v) => `league/${v}`),
  ..."luck records scoring lineups injuries".split(" ").map((v) => `stats/${v}`),
  ..."trades checker partners waivers suggestions players".split(" ").map((v) => `moves/${v}`),
  ..."grades picks no-moves origins redraft day".split(" ").map((v) => `draft/${v}`),
  "manager/1412",
  "player/1",
];

/**
 * The site uses each phone's own font. Tests use one fixed font instead, so
 * words take up the same room, and pictures match, on any machine.
 */
const FONT = `<style>${["latin", "latin-ext"]
  .map(
    (set) => `@font-face{font-family:"Test Font";font-weight:100 900;font-display:block;src:url(/test-font-${set}.woff2);unicode-range:${
      set === "latin" ? "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215" : "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB"
    }}`,
  )
  .join("")}body{font-family:"Test Font",sans-serif!important}</style>`;
const fontFile = (set: string) => fileURLToPath(new URL(`../node_modules/@fontsource-variable/inter/files/inter-${set}-wght-normal.woff2`, import.meta.url));

/** A stand-in shirt, a different colour for each club, so tests never need FPL's pictures. */
const shirt = (code: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="66" height="87"><path d="M14 8 2 24l11 8v50h40V32l11-8L52 8 40 4q-7 8-14 0z" fill="hsl(${(parseInt(code) * 47) % 360} 65% 48%)"/></svg>`;

export interface Site {
  page: Page;
  /** Everything that went wrong on the page: crashes and console errors. */
  errors: string[];
  /** Loads the site at a page ("live/matches") and waits for it to be there. */
  open: (hash: string, opts?: OpenOptions) => Promise<void>;
  /** Goes to another page the way tapping a link does. */
  go: (hash: string) => Promise<void>;
  /** The page's words, one line per line. */
  words: () => Promise<string>;
}
interface OpenOptions {
  scene?: Scene;
  /** Entry id, or null for a first visit. */
  team?: number | "looking" | null;
  /** Don't wait for the page to finish loading. */
  noWait?: boolean;
  /** Called with each /api path before answering: return a status to fail it, or "abort". */
  fail?: (name: string) => number | "abort" | { status: number; body: string } | undefined;
}

export const test = base.extend<{ site: Site }>({
  site: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`crash: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
    let now: OpenOptions = {};
    // The pages come with the real security headers, so a rule that blocks something we need fails here first.
    await page.route("http://localhost:4173/", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace("</head>", `${FONT}</head>`);
      await route.fulfill({ response, body, headers: { ...response.headers(), ...SECURITY_HEADERS } });
    });
    await page.route("**/test-font-*.woff2", (route) => route.fulfill({ contentType: "font/woff2", path: fontFile(/font-(.*)\.woff2/.exec(route.request().url())![1]) }));
    await page.route("**/api/**", async (route) => {
      const name = new URL(route.request().url()).pathname.slice(5).replace(/\//g, "_");
      const broken = now.fail?.(name);
      if (broken === "abort") return route.abort();
      if (typeof broken === "number") return route.fulfill({ status: broken, json: { error: "FPL is not responding and there is no saved copy yet." } });
      if (broken) return route.fulfill({ status: broken.status, contentType: "text/html", body: broken.body });
      if (name.startsWith("shirt_")) return route.fulfill({ contentType: "image/svg+xml", body: shirt(name.slice(6)) });
      const body = now.scene?.answers?.[name] ?? now.scene?.fallback?.(name) ?? SAVED[name];
      if (body === undefined) return route.fulfill({ status: 404, json: { error: "Not found" } });
      return route.fulfill({ json: body });
    });
    const ready = () => expect(page.locator("footer.footer-row")).toBeVisible({ timeout: 10_000 });
    await use({
      page,
      errors,
      open: async (hash, opts = {}) => {
        now = opts;
        const team = opts.team === undefined ? ME : opts.team;
        await page.clock.setFixedTime(new Date(opts.scene?.now ?? NOW));
        if (team !== null)
          await page.addInitScript((t) => localStorage.getItem("myTeamEntryId") ?? localStorage.setItem("myTeamEntryId", t), team === "looking" ? "" : String(team));
        await page.goto(`/#/${hash}`);
        if (!opts.fail && !opts.noWait) await ready();
      },
      go: async (hash) => {
        await page.evaluate((h) => {
          window.location.hash = h;
        }, `#/${hash}`);
        await ready();
      },
      words: () => page.locator("main").innerText(),
    });
  },
});
export { expect };

/** Things that only ever show when something is broken. */
export const JUNK = /\bNaN\b|undefined|Infinity|\bnull\b|\[object|Player \d+|Invalid Date/;

/** How far the page sticks out past the right of the screen. */
export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
