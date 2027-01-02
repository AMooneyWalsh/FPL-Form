import type { Page } from "@playwright/test";
import { expect, saved, test } from "./harness";
import { SCENES } from "./scenes";

const SAT = SCENES["Saturday afternoon"];
const stepBack = async (page: Page, n: number) => {
  for (let i = 0; i < n; i++) await page.getByRole("button", { name: "Previous gameweek" }).click();
};
const week = (page: Page) => page.locator(".gw-picker strong");
/** The card of a match, opened. */
const card = async (page: Page, i: number) => {
  const c = page.locator("article.match").nth(i);
  if ((await c.locator(".lv-head").getAttribute("aria-expanded")) !== "true") await c.locator(".lv-head").click();
  return c;
};

test.describe("Live: who's played, playing and still to play", () => {
  test("LIVE-01 Lineups are two teams side by side, keeper to forwards then bench, at every stage of a gameweek", async ({ site, page }) => {
    const info = new Map(saved("players").data.players.map((p: { id: number }) => [p.id, p]));
    const titles: Record<string, string> = { GKP: "Keeper", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" };
    for (const name of ["Saturday afternoon", "Deadline gone, nothing kicked off", "All over, not confirmed yet"]) {
      if (!SCENES[name]) throw new Error(`no scene called ${name}`);
      await site.open("live/matches", { scene: SCENES[name] });
      const c = await card(page, 0);
      await c.getByRole("button", { name: "Lineups", exact: true }).click();
      const mid = (await c.boundingBox())!;
      const centre = mid.x + mid.width / 2;
      const groups = await c.locator(".lv-group").evaluateAll((g) =>
        g.map((x) => ({
          title: x.getAttribute("aria-label")!,
          rows: [...x.querySelectorAll(".lv-row[data-player]")].map((e) => ({ id: Number(e.getAttribute("data-player")), x: e.getBoundingClientRect().x })),
        })),
      );
      expect(groups.map((g) => g.title), name).toEqual(["Keeper", "Defenders", "Midfielders", "Forwards", "Bench"]);
      const counting = [0, 0];
      for (const g of groups.slice(0, 4))
        for (const r of g.rows) {
          counting[r.x < centre ? 0 : 1]++;
          expect.soft(titles[(info.get(r.id) as { position: string }).position], `${name}, player ${r.id}`).toBe(g.title);
        }
      expect(counting, `${name}: eleven a side`).toEqual([11, 11]);
    }
  });
  test("LIVE-09 Each player in a lineup shows the right state: on now, played or still to play", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    const live = SAT.answers!.live_19.data;
    const info = new Map(saved("players").data.players.map((p: { id: number }) => [p.id, p]));
    const c = await card(page, 0);
    await c.getByRole("button", { name: "Lineups", exact: true }).click();
    const rows = await c.locator(".lv-row[data-player]").evaluateAll((l) => l.map((e) => ({ id: Number(e.getAttribute("data-player")), cls: [...e.classList] })));
    const seen = new Set<string>();
    for (const r of rows) {
      const team = (info.get(r.id) as { teamId: number }).teamId;
      const f = live.fixtures.find((x: { teamH: number; teamA: number }) => x.teamH === team || x.teamA === team);
      if (!f) continue;
      const allowed = f.finished || f.finishedProvisional ? ["played", "off"] : f.started ? ["playing", "bench"] : ["waiting"];
      seen.add(allowed[0]);
      expect.soft(allowed.some((s) => r.cls.includes(s)), `player ${r.id} is ${r.cls.join(" ")}, should be ${allowed.join(" or ")}`).toBe(true);
    }
    expect([...seen].sort()).toEqual(["played", "playing", "waiting"]);
  });
  for (const scheme of ["light", "dark"] as const)
    test(`LIVE-02 The five states look different from each other without reading a word @ ${scheme}`, async ({ site, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await site.open("live/matches", { scene: SAT });
      for (const view of ["Lineups", "Pitch"]) {
        const looks = new Map<string, string>();
        for (let i = 0; i < 7; i++) {
          const c = await card(page, i);
          await c.getByRole("button", { name: view, exact: true }).click();
          for (const fold of await c.locator("details:not([open]) > summary").all()) await fold.click();
          for (const [state, look] of await c.locator(view === "Pitch" ? ".pt-token .pt-pts" : ".lv-row .pt-pts").evaluateAll((all) =>
            all.map((e) => {
              const s = getComputedStyle(e);
              const filled = s.backgroundColor !== "rgba(0, 0, 0, 0)";
              return [
                ["playing", "played", "waiting", "bench", "off"].find((x) => e.classList.contains(x))!,
                [filled ? s.backgroundColor : "hollow", s.borderTopStyle, s.borderTopColor].join(" "),
              ];
            }),
          ))
            looks.set(state, look);
        }
        for (const s of ["playing", "played", "waiting", "bench"]) expect(looks.has(s), `${view} shows ${s}`).toBe(true);
        expect(new Set(looks.values()).size, `${view}: ${JSON.stringify([...looks])}`).toBe(looks.size);
      }
    });
  test("LIVE-03 The key under each view names every state that's showing, in the same colour", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    const c = await card(page, 0);
    for (const view of ["Positions", "Lineups", "Pitch"]) {
      await c.getByRole("button", { name: view, exact: true }).click();
      if (view === "Positions") await c.locator(".pt-edge-head").nth(2).click();
      const shown = await c.locator(".pt-pts:not(.pt-key .pt-pts)").evaluateAll((all) =>
        all.filter((e) => !e.closest("details:not([open])")).map((e) => ["playing", "played", "waiting", "bench", "off"].find((x) => e.classList.contains(x))!),
      );
      const named = await c.locator(".pt-key").first().innerText();
      const colours = (sel: string) => c.locator(sel).first().evaluate((e) => getComputedStyle(e).backgroundColor);
      expect.soft(await colours(".pt-key .pt-pts.played"), `${view}: the key's Played`).toBe(await colours(".pt-pts.played:not(.pt-key .pt-pts)"));
      const label = { playing: "Playing", played: "Played", waiting: "To play", bench: "On the bench", off: "Didn't play" } as Record<string, string>;
      expect(shown.length).toBeGreaterThan(0);
      for (const s of new Set(shown)) expect.soft(named, view).toContain(label[s]);
    }
  });
  test("LIVE-04 Each side's line says how many have played, are playing and are still to play, and matches the dots", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    for (const side of await page.locator(".lv-left > span").all()) {
      const words = await side.locator(".lv-summary").innerText();
      const playing = await side.locator(".lv-dot.playing").count();
      const waiting = await side.locator(".lv-dot.waiting").count();
      if (words !== "All played") expect(Number(/(\d+)\splayed/.exec(words)?.[1] ?? 0)).toBe(await side.locator(".lv-dot.played").count());
      expect(Number(/(\d+)\splaying/.exec(words)?.[1] ?? 0)).toBe(playing);
      expect(Number(/(\d+)\sto\splay/.exec(words)?.[1] ?? 0)).toBe(waiting);
    }
  });
  test("LIVE-05 Every score is the sum of the players counting for it", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    for (let i = 0; i < 7; i++) {
      const c = await card(page, i);
      await c.getByRole("button", { name: "Lineups", exact: true }).click();
      const score = (await c.locator(".lv-nums").innerText()).match(/\d+/g)!.map(Number);
      const sums = await c.evaluate((el) => {
        const sum = [0, 0];
        for (const g of el.querySelectorAll(".lv-group"))
          for (const [k, col] of [...g.querySelectorAll(":scope > .lv-row")].entries())
            if (col.matches(".lv-row:not(.spare)")) sum[k % 2] += Number(col.querySelector(".pt-pts")?.textContent) || 0;
        return sum;
      });
      expect.soft(sums, `match ${i + 1}`).toEqual(score);
    }
  });
  test("LIVE-06 The side behind is greyed, and the line under the score says who's ahead", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    for (const c of await page.locator("article.match").all()) {
      const [a, b] = (await c.locator(".lv-nums").innerText()).match(/\d+/g)!.map(Number);
      await expect(c.locator(".lv-nums .behind")).toHaveCount(a === b ? 0 : 1);
      if (a === b) continue;
      await expect(c.locator(".lv-nums .behind")).toHaveText(String(Math.min(a, b)));
      const ahead = (await c.locator(".lv-name").allInnerTexts())[a > b ? 0 : 1];
      await expect(c.locator(".lv-story")).toContainText(`${ahead} leads`);
    }
  });
  test("LIVE-08 Expected points say they're from the deadline, so they aren't mistaken for the win chance now", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    await expect(page.locator(".lv-xp").first()).toContainText("Expected at the deadline");
  });
  test("LIVE-07 A player whose match is off or who has no match says so once, not \"Didn't play\" as well", async ({ site, page }) => {
    await site.open("live/matches", { scene: SCENES["Blank, double and postponed matches"] });
    for (let i = 0; i < 7; i++) await (await card(page, i)).getByRole("button", { name: "Lineups", exact: true }).click();
    const rows = await page.locator(".lv-row").allInnerTexts();
    expect(rows.some((r) => /No match this week|postponed/i.test(r))).toBe(true);
    for (const r of rows) expect.soft(r).not.toMatch(/Didn't play[\s\S]*No match|No match[\s\S]*Didn't play/);
  });
});

test.describe("Live: getting about", () => {
  test("LIVE-30 Tapping a player who has started shows how he got his points, and one who hasn't shows his expected points", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    const c = await card(page, 0);
    await c.getByRole("button", { name: "Pitch", exact: true }).click();
    for (const [state, started] of [["played", true], ["playing", true], ["waiting", false]] as const) {
      const token = c.locator(`.pt-token.${state}`).first();
      const points = await token.locator(".pt-pts").innerText();
      await token.click();
      const box = c.locator(".pt-why");
      if (started) {
        await expect(box).not.toContainText("season average");
        await expect(box.locator(".total span").last()).toHaveText(points);
        await expect(box).toContainText("Expected at the deadline");
      } else await expect(box).toContainText("season average");
      await token.click();
    }
  });
  test("LIVE-10 The week you're looking at is in the link, so it survives a refresh and can be sent", async ({ site, page }) => {
    await site.open("live/matches");
    await stepBack(page, 3);
    await expect(page).toHaveURL(/gw=16/);
    await page.reload();
    await expect(week(page)).toHaveText("Gameweek 16");
  });
  test("LIVE-11 The week stays when you switch between Matches, Table, Bonus and Fixtures", async ({ site, page }) => {
    await site.open("live/matches");
    await stepBack(page, 3);
    for (const v of ["Table", "Bonus", "Fixtures", "Matches"]) {
      await page.locator(".subnav a", { hasText: v }).click();
      await expect(week(page)).toHaveText("Gameweek 16");
    }
  });
  test("LIVE-12 Back from a manager's page returns to the same week", async ({ site, page }) => {
    await site.open("live/table");
    await stepBack(page, 3);
    await page.locator('main a[href^="#/manager/"]').first().click();
    await page.locator(".back-link").click();
    await expect(week(page)).toHaveText("Gameweek 16");
  });
  test("LIVE-13 From a match to a player's page and Back: the match is still open and the page hasn't moved", async ({ site, page }) => {
    await site.open("live/matches", { scene: SAT });
    const c = await card(page, 3);
    await c.getByRole("button", { name: "Lineups", exact: true }).click();
    await c.locator("button.lv-row-main").first().click();
    const link = c.locator('a[href^="#/player/"]').first();
    await link.scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => scrollY);
    await link.click();
    await expect(page).toHaveURL(/player\/\d+/);
    await page.locator(".back-link").click();
    await expect(page.locator(".lv-head").nth(3)).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => page.evaluate((was) => Math.abs(scrollY - was), y)).toBeLessThan(200);
  });
  test("LIVE-14 Your choice of Positions, Lineups or Pitch is remembered", async ({ site, page }) => {
    await site.open("live/matches");
    await (await card(page, 0)).getByRole("button", { name: "Pitch", exact: true }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "Pitch", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
  });
  test("LIVE-15 You can't go before gameweek 1 or past the next one", async ({ site, page }) => {
    await site.open("live/matches?gw=1");
    await expect(page.getByRole("button", { name: "Previous gameweek" })).toBeDisabled();
    await site.go("live/matches?gw=20");
    await expect(page.getByRole("button", { name: "Next gameweek" })).toBeDisabled();
  });
  test("LIVE-16 When the gameweek moves on, an open page moves with it", async ({ site, page }) => {
    const before = saved("game");
    Object.assign(before.data, { current_event: 18, current_event_finished: true, next_event: 19 });
    const scene = { answers: { game: before } };
    await site.open("live/matches", { scene });
    scene.answers.game = saved("game");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(week(page)).toHaveText("Gameweek 19");
    expect(site.errors).toEqual([]);
  });
  test("LIVE-17 \"Team news is in\" only shows while there's still a match to wait for", async ({ site, page }) => {
    await site.open("live/matches", { scene: SCENES["All over, not confirmed yet"] });
    await expect(page.locator("main")).not.toContainText("Team news is in");
  });
  for (const view of ["matches", "table", "bonus", "fixtures"])
    test(`LIVE-18 Every gameweek of the season so far opens with no junk and nothing off the side @ ${view}`, async ({ site, page }) => {
      test.setTimeout(60_000);
      await site.open(`live/${view}`);
      for (let gw = 1; gw <= 20; gw++) {
        await site.go(`live/${view}?gw=${gw}`);
        await expect(week(page)).toHaveText(`Gameweek ${gw}`);
        await expect(page.locator("main")).not.toContainText("Loading");
        if (view === "matches") while (await page.locator(".lv-head[aria-expanded=false]").count()) await page.locator(".lv-head[aria-expanded=false]").first().click();
        const words = await site.words();
        expect.soft(words, `GW${gw}`).not.toMatch(/\bNaN\b|undefined|\[object|Player \d+/);
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `GW${gw} width`).toBeLessThanOrEqual(0);
      }
      expect(site.errors).toEqual([]);
    });
});
