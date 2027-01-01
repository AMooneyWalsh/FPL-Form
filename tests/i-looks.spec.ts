import { PAGES, expect, test } from "./harness";
import { SCENES } from "./scenes";

/**
 * A photo of every page, kept in tests/looks/. If a change moves or recolours
 * something, the new photo won't match and this fails, so nothing changes
 * looks by accident. After a change that's meant, look at the new pictures and
 * save them with `npm run looks`.
 */
const SAT = SCENES["Saturday afternoon"];
const photo = { maxDiffPixelRatio: 0.01, threshold: 0.25, animations: "disabled" as const };

test.describe("Looks the same as last time", () => {
  for (const p of PAGES)
    test(`LOOK-01 Every page looks as it did when it was last approved @ ${p}`, async ({ site, page }) => {
      await page.setViewportSize({ width: 390, height: 1500 });
      await site.open(p, { scene: SAT });
      await page.waitForTimeout(400);
      await expect(page).toHaveScreenshot(`${p.replace("/", "-")}.png`, photo);
    });
  for (const p of ["live/matches", "league/table", "stats/luck", "moves/suggestions"])
    test(`LOOK-02 Dark mode looks as it did when it was last approved @ ${p}`, async ({ site, page }) => {
      await page.setViewportSize({ width: 390, height: 1200 });
      await page.emulateMedia({ colorScheme: "dark" });
      await site.open(p, { scene: SAT });
      await page.waitForTimeout(400);
      await expect(page).toHaveScreenshot(`dark-${p.replace("/", "-")}.png`, photo);
    });
  for (const view of ["Positions", "Lineups", "Pitch"])
    test(`LOOK-03 An open match looks as it did when it was last approved, in each view @ ${view}`, async ({ site, page }) => {
      await page.setViewportSize({ width: 390, height: 1500 });
      await site.open("live/matches", { scene: SAT });
      const card = page.locator("article.match").first();
      await card.getByRole("button", { name: view, exact: true }).click();
      await expect(card).toHaveScreenshot(`match-${view.toLowerCase()}.png`, photo);
    });
  for (const view of ["Phone size", "Pitch"])
    test(`LOOK-04 The match share picture looks as it did when it was last approved @ ${view}`, async ({ site, page }) => {
      await site.open("live/matches", { scene: SAT });
      await page.locator("article.match .share-btn").first().click();
      await page.getByRole("radio", { name: view }).click();
      const img = page.locator(".share-preview img");
      await expect(img).toBeVisible();
      await expect(img).toHaveScreenshot(`share-${view.split(" ")[0].toLowerCase()}.png`, photo);
    });
  for (const w of [320, 768])
    test(`LOOK-05 Small phones and tablets look as they did when last approved @ ${w}px`, async ({ site, page }) => {
      await page.setViewportSize({ width: w, height: 1000 });
      await site.open("live/matches", { scene: SAT });
      await page.waitForTimeout(300);
      await expect(page).toHaveScreenshot(`width-${w}.png`, photo);
    });
});
