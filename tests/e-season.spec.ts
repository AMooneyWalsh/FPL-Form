import { JUNK, PAGES, expect, overflow, test } from "./harness";
import { SCENES } from "./scenes";

test.describe("Every stage of the season, and odd weeks", () => {
  for (const [name, scene] of Object.entries(SCENES))
    test(`SEASON-01 Every page works: no errors, no junk words, nothing off the side, never empty @ ${name}`, async ({ site, page }) => {
      test.setTimeout(90_000);
      await site.open(PAGES[0], { scene });
      for (const p of PAGES) {
        await site.go(p);
        await page.waitForTimeout(40);
        const words = (await site.words()).replace(/Updated[\s\S]*/, "").trim();
        const junk = JUNK.exec(words);
        expect.soft(junk && words.slice(Math.max(0, junk.index - 60), junk.index + 40), p).toBeNull();
        expect.soft(words.length, `${p} is nearly empty: ${words}`).toBeGreaterThan(25);
        expect.soft(await overflow(page), `${p} width`).toBeLessThanOrEqual(0);
      }
      expect(site.errors).toEqual([]);
    });
  test("SEASON-02 Once the season's over: no odds for games that don't exist, no waiver tips, and the waiver order says it's the last", async ({ site }) => {
    await site.open("league/odds", { scene: SCENES["Season over"] });
    expect(await site.words()).not.toMatch(/last 0 gameweeks|next GW/i);
    await site.go("moves/suggestions");
    expect(await site.words()).not.toMatch(/Drop /);
    await site.go("moves/waivers");
    expect(await site.words()).toContain("no more waivers");
  });
  test("SEASON-03 With no trades in the league, Trades says so instead of showing an empty table", async ({ site, page }) => {
    await site.open("moves/trades", { scene: SCENES["No trades or signings all season"] });
    await expect(page.locator("main .notice")).toContainText("No trades");
    await expect(page.locator("main table")).toHaveCount(0);
  });
  test("SEASON-04 A player FPL added today is called a new player, never a number", async ({ site, page }) => {
    await site.open("live/matches", { scene: SCENES["A player FPL added today"] });
    await page.locator("article.match .segmented").first().getByRole("button", { name: "Lineups" }).click();
    expect(await site.words()).toMatch(/new player/i);
  });
  test("SEASON-05 Names with code in them are shown as words, never run", async ({ site, page }) => {
    await site.open("league/table", { scene: SCENES["Awkward names"] });
    await expect(page.locator("main")).toContainText("<script>alert(1)</script>");
    await expect(page.locator("main script")).toHaveCount(0);
  });
});

test.describe("Deadlines", () => {
  for (const [zone, time] of [
    ["Europe/Dublin", "Mon 18:00"],
    ["America/New_York", "Mon 13:00"],
    ["Australia/Sydney", "Tue 05:00"],
    ["Asia/Kolkata", "Mon 23:30"],
  ])
    test.describe(() => {
      test.use({ timezoneId: zone });
      test(`TIME-01 Deadlines show in the time where you are @ ${zone}`, async ({ site, page }) => {
        await site.open("league/table");
        await expect(page.locator(".deadlines")).toContainText(time);
      });
    });
  for (const [now, says] of [
    ["2027-01-04T17:59:20Z", /Trades & waivers/i],
    ["2027-01-04T18:00:30Z", /Team deadline/i],
    ["2027-01-05T17:30:00Z", /30 min/],
    ["2027-01-05T18:01:00Z", /GW21|GW20/],
  ] as const)
    test(`TIME-02 The deadline box counts down and moves on the moment one passes @ ${now}`, async ({ site, page }) => {
      await site.open("league/table", { scene: { now } });
      await expect(page.locator(".deadlines")).toContainText(says);
      if (now.includes("18:00:30")) await expect(page.locator(".deadlines")).not.toContainText(/waivers\s*Mon 18:00/i);
    });
});
