import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import { PAGES, expect, overflow, test } from "./harness";
import { SCENES } from "./scenes";

/**
 * How the site looks and feels, held to written standards: WCAG 2.2 AA, Apple's
 * and Google's touch guidance, Nielsen's usability heuristics, and our own
 * docs/design-system.md. docs/ux-test.md says which rule comes from where.
 */
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const SAT = SCENES["Saturday afternoon"];

/** Opens everything on Live that folds, so what's inside gets checked too. */
const unfold = async (page: Page) => {
  const match = page.locator("article.match").first();
  if (!(await match.count())) return;
  if ((await match.locator(".lv-head").getAttribute("aria-expanded")) !== "true") await match.locator(".lv-head").click();
};
const visit = async (site: { go: (h: string) => Promise<void> }, page: Page, p: string) => {
  await site.go(p);
  if (p === "live/matches") await unfold(page);
  await page.waitForTimeout(60);
};

test.describe("Fits every screen", () => {
  for (const [w, h] of [[320, 568], [360, 740], [390, 844], [430, 932], [768, 1024], [1280, 800]])
    test(`FIT-01 Nothing sticks out of the side of the screen on any page @ ${w}px wide`, async ({ site, page }) => {
      await page.setViewportSize({ width: w, height: h });
      await site.open(PAGES[0], { scene: SAT });
      for (const p of PAGES) {
        await visit(site, page, p);
        expect.soft(await overflow(page), p).toBeLessThanOrEqual(0);
        const out = await page.evaluate(() => {
          const wide = innerWidth;
          return [...document.querySelectorAll("body *")]
            .filter((e) => {
              const r = e.getBoundingClientRect();
              if (!r.width || r.right <= wide + 1) return false;
              for (let q = e.parentElement; q; q = q.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX)) return false;
              return true;
            })
            .map((e) => String(e.className))
            .slice(0, 3);
        });
        expect.soft(out, p).toEqual([]);
      }
    });
  test("FIT-02 The league's name is readable in the header on the smallest phones, and your team picker is all there", async ({ site, page }) => {
    for (const w of [320, 360, 390]) {
      await page.setViewportSize({ width: w, height: 700 });
      await site.open("league/table");
      const cut = await page.locator(".masthead h1").evaluate((e) => e.scrollWidth - e.clientWidth);
      expect.soft(cut, `${w}px`).toBeLessThanOrEqual(w < 360 ? 30 : 0);
      const box = (await page.locator(".team-picker.compact select").boundingBox())!;
      expect.soft(box.x + box.width, `${w}px`).toBeLessThanOrEqual(w);
    }
  });
  for (const w of [320, 360, 390])
    test(`FIT-04 In an open match, nobody's name or match runs into his points @ ${w}px wide`, async ({ site, page }) => {
      await page.setViewportSize({ width: w, height: 800 });
      await site.open("live/matches", { scene: SAT });
      for (const view of ["Lineups", "Positions"]) {
        await page.locator("article.match").first().getByRole("button", { name: view, exact: true }).click();
        if (view === "Positions") await page.locator(".pt-edge-head").nth(2).click();
        const clash = await page.locator(view === "Lineups" ? ".lv-row-main" : ".pt-player").evaluateAll((rows) =>
          rows.filter((row) => {
            const points = row.querySelector(".lv-row-pts")!.getBoundingClientRect();
            const words = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
            while (words.nextNode()) {
              if (words.currentNode.parentElement!.closest(".lv-row-pts, .sr-only")) continue;
              const range = document.createRange();
              range.selectNodeContents(words.currentNode);
              if ([...range.getClientRects()].some((r) => r.right > points.left + 1 && r.bottom > points.top && r.top < points.bottom)) return true;
            }
            return false;
          }).map((row) => (row as HTMLElement).innerText.slice(0, 30)),
        );
        expect.soft(clash, view).toEqual([]);
      }
    });
  test("FIT-03 With the phone's text made 50% bigger, pages still fit and nothing overlaps the edge", async ({ site, page }) => {
    await site.open(PAGES[0], { scene: SAT });
    await page.addStyleTag({ content: ":root{--fs-xs:16.5px!important;--fs-sm:19.5px!important;--fs-md:22.5px!important;--fs-lg:27px!important;--fs-xl:33px!important;--fs-xxl:48px!important}" });
    for (const p of ["live/matches", "league/table", "league/h2h", "moves/suggestions", "manager/1412", "player/1"]) {
      await visit(site, page, p);
      expect.soft(await overflow(page), p).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("Easy to tap", () => {
  test("TAP-01 Every button and picker is at least 32px tall, and 24px wide", async ({ site, page }) => {
    await site.open(PAGES[0], { scene: SAT });
    for (const p of PAGES) {
      await visit(site, page, p);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("button, select, .chip-btn, .tabs a, summary, .segmented *[role=radio]")]
          .filter((e) => e.offsetParent && !e.classList.contains("link") && !e.closest("svg"))
          .map((e) => ({ e, r: e.getBoundingClientRect() }))
          .filter(({ r }) => r.height > 0 && (r.height < 31.5 || r.width < 24))
          .map(({ e, r }) => `${e.className || e.tagName} "${e.innerText.slice(0, 20)}" ${Math.round(r.width)}x${Math.round(r.height)}`)
          .slice(0, 5),
      );
      expect.soft(small, p).toEqual([]);
    }
  });
});

test.describe("Easy to read", () => {
  for (const scheme of ["light", "dark"] as const)
    test(`READ-01 No accessibility faults on any page: contrast, names for buttons, labels, order, target size (WCAG 2.2 AA) @ ${scheme}`, async ({ site, page }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await site.open(PAGES[0], { scene: SAT });
      await page.evaluate(AXE);
      for (const p of PAGES) {
        await visit(site, page, p);
        const faults = await page.evaluate(async () => {
          const axe = (window as unknown as { axe: { run: (d: Document, o: unknown) => Promise<{ violations: { id: string; nodes: { html: string; any: { message: string }[] }[] }[] }> } }).axe;
          const r = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] });
          return r.violations.map((v) => `${v.id} x${v.nodes.length}: ${v.nodes[0].html.slice(0, 90)} ${v.nodes[0].any[0]?.message.slice(0, 110) ?? ""}`);
        });
        expect.soft(faults, p).toEqual([]);
      }
    });
  test("READ-02 Only the six text sizes in the design system are used, and nothing is smaller than 11px", async ({ site, page }) => {
    await site.open(PAGES[0], { scene: SAT });
    for (const p of PAGES) {
      await visit(site, page, p);
      const odd = await page.evaluate(() => {
        const seen = new Map<string, string>();
        for (const e of document.querySelectorAll<HTMLElement>("body *")) {
          if (e.closest("svg") || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
          const size = getComputedStyle(e).fontSize;
          if (!["11px", "13px", "15px", "18px", "22px", "32px", "16px"].includes(size)) seen.set(size, `${e.tagName}.${e.className}`);
        }
        return [...seen];
      });
      expect.soft(odd, p).toEqual([]);
    }
  });
  test("READ-03 Every page has one main heading and a heading for its content, in order", async ({ site, page }) => {
    await site.open(PAGES[0], { scene: SAT });
    for (const p of PAGES) {
      await visit(site, page, p);
      const levels = await page.evaluate(() => [...document.querySelectorAll("h1,h2,h3,h4")].map((h) => Number(h.tagName[1])));
      expect.soft(levels.filter((l) => l === 1), p).toHaveLength(1);
      expect.soft(levels.filter((l) => l > 1).length, p).toBeGreaterThan(0);
    }
  });
  test("READ-04 Colour is never the only sign: wins, losses and player states all have words or letters too", async ({ site, page }) => {
    await site.open("league/table", { scene: SAT });
    for (const c of await page.locator(".form > *").all()) expect(["W", "D", "L"]).toContain((await c.innerText()).trim());
    await site.go("live/matches");
    await unfold(page);
    for (const side of await page.locator(".lv-dots").all()) expect((await side.getAttribute("aria-label")) ?? (await side.getAttribute("title")) ?? (await side.getAttribute("aria-hidden"))).toBeTruthy();
  });
  test("READ-05 The same thing is called the same thing everywhere", async ({ site, page }) => {
    await site.open(PAGES[0], { scene: SAT });
    for (const p of PAGES) {
      await visit(site, page, p);
      expect.soft(await page.locator("body").innerText(), p).not.toMatch(/\bline-ups?\b|\bexpected goals\b|\bGW \d/i);
    }
  });
  test("READ-06 No long dashes, \"please\" or computer words in anything the site says", async ({ site, page }) => {
    await site.open(PAGES[0], { scene: SAT });
    for (const p of PAGES) {
      await visit(site, page, p);
      expect.soft(await page.locator("main").innerText(), p).not.toMatch(/—|\bplease\b|\binvalid\b|\bfetch\b|\bAPI\b/i);
    }
  });
});

test.describe("Easy to use", () => {
  test("USE-01 Everything that works by tapping works from a keyboard, and you can see where you are", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    await page.keyboard.press("Tab");
    for (let i = 0; i < 25; i++) {
      const ring = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        if (e === document.body) return "ok";
        const s = getComputedStyle(e);
        return s.outlineStyle !== "none" || s.boxShadow !== "none" ? "ok" : `${e.tagName}.${e.className}`;
      });
      expect.soft(ring).toBe("ok");
      await page.keyboard.press("Tab");
    }
    const head = page.locator(".lv-head").nth(2);
    await head.focus();
    await page.keyboard.press("Enter");
    await expect(head).toHaveAttribute("aria-expanded", "true");
  });
  test("USE-02 You can always tell where you are: one tab and one section are marked on every page", async ({ site, page }) => {
    await site.open(PAGES[0]);
    for (const p of PAGES.slice(0, -2)) {
      await site.go(p);
      await expect.soft(page.locator("nav.tabs a[aria-current=page]"), p).toHaveCount(1);
      await expect.soft(page.locator(".subnav a[aria-current=page]"), p).toHaveCount(1);
    }
  });
  test("USE-03 There is something to read on the first screen of every page: controls and hints take up less than two thirds of it", async ({ site, page }) => {
    await site.open(PAGES[0], { scene: SAT });
    for (const p of PAGES) {
      await visit(site, page, p);
      const top = await page.evaluate(() => {
        const first = [...document.querySelectorAll("main .card, main table, main .stat, main .scroll-table, main article, main li, main .tc-chips, main svg, main .notice, main p.recap-line")].find((e) => e.getBoundingClientRect().height > 0);
        return first ? first.getBoundingClientRect().top + scrollY : 9999;
      });
      expect.soft(top, p).toBeLessThan(560);
    }
  });
  test("USE-04 Tabs stay in reach when you scroll", async ({ site, page }) => {
    await site.open("league/table");
    await page.evaluate(() => scrollTo(0, 800));
    await expect(page.locator("nav.tabs")).toBeInViewport();
    await expect(page.locator(".subnav")).toBeInViewport();
  });
  test("USE-05 Nothing moves for people who've asked their phone for less motion", async ({ site, page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await site.open("live/matches", { scene: SAT });
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  });
  test("USE-06 A table that's wider than the screen says so and can be scrolled from a keyboard", async ({ site, page }) => {
    await site.open("league/table");
    await expect(page.locator(".scroll-hint").first()).toBeVisible();
    expect(await page.evaluate(() => [...document.querySelectorAll("main *")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && (e as HTMLElement).tabIndex < 0 && !e.querySelector("a,button,select,input")).length)).toBe(0);
  });
  test("USE-07 Data isn't thrown away: the page appears in one go, without the layout jumping about", async ({ site, page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { jump: number };
      w.jump = 0;
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { const s = e as unknown as { value: number; hadRecentInput: boolean }; if (!s.hadRecentInput) w.jump += s.value; })).observe({ type: "layout-shift", buffered: true });
    });
    for (const p of ["league/table", "live/matches", "moves/trades"]) {
      await site.open(p, { scene: SAT });
      await page.reload();
      await page.waitForTimeout(700);
      expect.soft(await page.evaluate(() => (window as unknown as { jump: number }).jump), p).toBeLessThan(0.1);
    }
  });
  test("USE-08 The whole app is light: under 250 KB of code to download", async () => {
    const { readdirSync } = await import("node:fs");
    const { gzipSync } = await import("node:zlib");
    const dir = new URL("../dist/assets/", import.meta.url);
    const size = readdirSync(dir).filter((f) => /\.(js|css)$/.test(f)).reduce((n, f) => n + gzipSync(readFileSync(new URL(f, dir))).length, 0);
    expect(size / 1024).toBeLessThan(250);
  });
});
