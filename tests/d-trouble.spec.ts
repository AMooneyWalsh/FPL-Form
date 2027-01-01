import type { Page } from "@playwright/test";
import { NOW, expect, saved, test } from "./harness";

const main = (page: Page) => page.locator("main");
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const ago = (hours: number) => new Date(Date.parse(NOW) - hours * 3600e3).toISOString();
/** Fails the first time a path is asked for. */
const once = (path: string) => {
  let n = 0;
  return (name: string) => (name === path && n++ === 0 ? 502 : undefined);
};

test.describe("When FPL or the connection goes wrong", () => {
  for (const part of ["config", "league", "game", "players", "trades", "transactions", "draft", "ownership"])
    test(`DOWN-01 If a piece every page needs can't be loaded, it says so in plain words with a Try again button @ ${part}`, async ({ site, page }) => {
      await site.open("league/table", { fail: (n) => (n === part ? 502 : undefined) });
      await expect(main(page)).toContainText("Couldn't load the league");
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    });
  test("DOWN-02 Try again works once FPL is back", async ({ site, page }) => {
    await site.open("league/table", { fail: once("trades") });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(main(page)).toContainText("League table");
  });
  test("DOWN-03 One bad moment sorts itself out when you come back to the page", async ({ site, page }) => {
    await site.open("league/table", { fail: once("trades") });
    await expect(main(page)).toContainText("Couldn't load");
    await comeBack(page);
    await expect(main(page)).toContainText("League table");
  });
  test("DOWN-04 Errors are never computer-speak: a web page instead of data, or no connection", async ({ site, page }) => {
    const raw = /Unexpected token|JSON|Failed to fetch|Load failed|NetworkError|TypeError/;
    await site.open("league/table", { fail: (n) => (n === "trades" ? { status: 200, body: "<html>maintenance</html>" } : undefined) });
    await expect(main(page)).toContainText("Couldn't load the league");
    expect(await site.words()).not.toMatch(raw);
    await site.open("stats/luck", { fail: (n) => (n === "league" ? "abort" : undefined) });
    await page.reload();
    await expect(main(page)).toContainText("Couldn't load the league");
    expect(await site.words()).not.toMatch(raw);
  });
  for (const [what, page_, path, says] of [
    ["fixture difficulty", "moves/suggestions", /^fdr$/, "difficulty ratings couldn't be loaded"],
    ["every gameweek", "league/table", /^gw_/, "Couldn't load any gameweeks"],
    ["one gameweek", "stats/lineups", /^gw_7$/, "Couldn't load GW7"],
    ["two gameweeks", "draft/origins", /^gw_(7|9)$/, "GW7, GW9"],
    ["live scores", "live/matches", /^live_19$/, "Couldn't load the live scores"],
    ["points by action", "stats/scoring", /^points_/, "ouldn't"],
    ["one week of points by action", "stats/scoring", /^points_5$/, "GW5"],
    ["a player's matches", "player/1", /^player_/, "Couldn't get his matches"],
  ] as const)
    test(`DOWN-05 If one part is missing, the page says which and the rest still works @ ${what}`, async ({ site, page }) => {
      await site.open(page_, { fail: (n) => (path.test(n) ? 502 : undefined) });
      await expect(main(page)).toContainText(says);
      expect(site.errors).toEqual([]);
    });
  for (const [what, page_, path, still] of [
    ["forecast", "live/matches", /^forecast$/, /Adam\s+\d+%/],
    ["longer forecast", "live/matches", /^outlook_/, /Adam\s+\d+%/],
    ["saved prediction", "live/matches", /^prediction_/, /Suzuki/],
    ["team sheets", "live/matches", /^teamsheets_/, /Suzuki/],
    ["main game league", "league/odds", /^classic$/, /title/i],
  ] as const)
    test(`DOWN-06 Extras that can't be loaded are just left out, with no error @ ${what}`, async ({ site, page }) => {
      await site.open(page_, { fail: (n) => (path.test(n) ? 502 : undefined) });
      await expect.poll(() => site.words()).toMatch(still);
      expect(site.errors).toEqual([]);
    });
  test("DOWN-07 If shirt pictures fail, the page and the share picture still work", async ({ site, page }) => {
    await site.open("live/matches", { fail: (n) => (n.startsWith("shirt_") ? "abort" : undefined) });
    await page.locator("article .share-btn").first().click();
    await page.getByRole("radio", { name: "Pitch" }).click();
    await expect(page.locator(".share-preview img")).toBeVisible({ timeout: 15_000 });
  });
  test("DOWN-08 Live scores that are old say so, instead of carrying a Live badge as if they were now", async ({ site, page }) => {
    const live = saved("live_19");
    Object.assign(live, { stale: true, fetchedAt: ago(3) });
    const fresh = Object.fromEntries(["league", "game", "trades", "transactions", "ownership", "players"].map((n) => [n, { ...saved(n), fetchedAt: NOW }]));
    await site.open("live/matches", { scene: { answers: { ...fresh, live_19: live } } });
    await expect(main(page)).toContainText(/3 hours/);
    await expect(main(page)).not.toContainText("Updated just now");
    await expect(main(page)).not.toContainText("updates every 30 seconds");
  });
  for (const part of ["league", "ownership"])
    test(`DOWN-09 When FPL is down and we're showing an old copy, there's a warning with how old @ ${part}`, async ({ site, page }) => {
      await site.open("moves/suggestions", { scene: { answers: { [part]: { ...saved(part), stale: true, fetchedAt: ago(5) } } } });
      await expect(main(page)).toContainText(/can't reach FPL[\s\S]*5 hours ago/);
    });
  test("DOWN-10 Going offline keeps what's loaded, and other pages still open", async ({ site, page }) => {
    await site.open("league/table");
    await page.context().setOffline(true);
    await comeBack(page);
    await site.go("stats/records");
    await expect(main(page)).toContainText("Highest scores");
  });
  test("DOWN-11 While loading it says so, rather than a blank page", async ({ page }) => {
    await page.route("**/api/**", () => {});
    await page.goto("/#/league/table");
    await expect(main(page)).toContainText("Loading the league");
  });
  test("DOWN-12 New data arriving doesn't move the page or lose a half-built trade", async ({ site, page }) => {
    await site.open("manager/1412");
    await page.evaluate(() => scrollTo(0, 900));
    await comeBack(page);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => scrollY)).toBe(900);
    await site.go("moves/checker");
    await main(page).locator("select").selectOption({ label: "Ross" });
    await page.locator(".tc-chips").nth(3).locator("button").first().click();
    await comeBack(page);
    await page.waitForTimeout(400);
    await expect(page.locator(".tc-chip.active")).toHaveCount(1);
  });
});
