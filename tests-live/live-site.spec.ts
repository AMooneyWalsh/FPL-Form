import { expect, test } from "@playwright/test";
import { SECURITY_HEADERS } from "../shared/headers";
import { JUNK, PAGES, overflow } from "../tests/harness";

test.describe("The real site, with today's data", () => {
  test("REAL-01 Every page opens with real data: no errors, no junk words, nothing off the side", async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/#/live/matches");
    for (const p of PAGES) {
      await page.evaluate((h) => (location.hash = h), `#/${p}`);
      await expect(page.locator("footer.footer-row")).toBeVisible();
      await page.waitForTimeout(500);
      const words = (await page.locator("main").innerText()).replace(/Updated[\s\S]*/, "");
      expect.soft(JUNK.exec(words)?.[0], p).toBeUndefined();
      expect.soft(words.trim().length, `${p} is nearly empty`).toBeGreaterThan(25);
      expect.soft(await overflow(page), `${p} width`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
  test("REAL-02 The site's data is fresh: no warning that FPL can't be reached", async ({ page }) => {
    await page.goto("/#/league/table");
    await expect(page.locator("main")).toContainText("League table");
    await expect(page.locator("main")).not.toContainText("can't reach FPL");
  });
  test("REAL-03 Share makes a picture", async ({ page }) => {
    await page.goto("/#/league/table");
    await page.locator("main .share-btn").first().click();
    await expect(page.locator(".share-preview img")).toBeVisible();
  });
  test("REAL-04 The plain http and www addresses go to the secure one, and the security settings are on", async ({ request }) => {
    for (const from of ["http://draftyinhere.com/", "http://www.draftyinhere.com/", "https://www.draftyinhere.com/"]) {
      const r = await request.get(from, { maxRedirects: 0 });
      expect.soft(r.status(), from).toBeGreaterThanOrEqual(301);
      expect.soft(r.headers().location, from).toBe("https://draftyinhere.com/");
    }
    const headers = (await request.get("/")).headers();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect.soft(headers[name.toLowerCase()], name).toBe(value);
  });
  test("REAL-05 Missing files and made-up players say \"not found\", not something misleading", async ({ request }) => {
    for (const path of ["/no-such-file.js", "/api/nonsense", "/api/player/999999"]) expect.soft((await request.get(path)).status(), path).toBe(404);
    expect(await (await request.get("/robots.txt")).text()).toMatch(/user-agent/i);
  });
});
