import type { Page } from "@playwright/test";
import { PAGES, expect, test } from "./harness";
import { SCENES } from "./scenes";

/** Notes down every word drawn on a picture, and where it landed. */
const watchWords = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { drawn: unknown[] };
    w.drawn = [];
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (s, x, y, max) {
      const t = this.getTransform();
      const wide = this.measureText(s).width;
      const left = this.textAlign === "center" ? x - wide / 2 : this.textAlign === "right" || this.textAlign === "end" ? x - wide : x;
      w.drawn.push({ s: String(s), l: left * t.a + t.e, r: (left + wide) * t.a + t.e, y: y * t.d + t.f, size: parseFloat(/([\d.]+)px/.exec(this.font)![1]) * t.a, w: this.canvas.width, h: this.canvas.height });
      return max === undefined ? draw.call(this, s, x, y) : draw.call(this, s, x, y, max);
    };
  });
interface Word { s: string; l: number; r: number; y: number; size: number; w: number; h: number }

/** Opens one Share button in every size it has, and checks each picture. */
async function everySize(page: Page, i: number, where: string) {
  await page.evaluate(() => ((window as unknown as { drawn: unknown[] }).drawn = []));
  await page.locator("main .share-btn").nth(i).click();
  const sizes = page.locator(".share-size [role=radio]");
  const many = await sizes.count();
  for (let k = 0; k < Math.max(1, many); k++) {
    const name = many ? await sizes.nth(k).innerText() : "only size";
    if (many && (await sizes.nth(k).getAttribute("aria-checked")) !== "true") {
      const before = await page.locator(".share-preview img").getAttribute("src");
      await page.evaluate(() => ((window as unknown as { drawn: unknown[] }).drawn = []));
      await sizes.nth(k).click();
      await expect(page.locator(`.share-preview img[src="${before}"]`)).toHaveCount(0);
    }
    await expect(page.locator(".share-preview img")).toBeVisible({ timeout: 15_000 });
    const pic = await page.evaluate(async () => {
      const img = document.querySelector<HTMLImageElement>(".share-preview img")!;
      await img.decode();
      const drawn = (window as unknown as { drawn: Word[] }).drawn.filter((d) => d.w === img.naturalWidth);
      return { w: img.naturalWidth, h: img.naturalHeight, alt: img.alt, drawn };
    });
    const at = `${where}, ${name}`;
    expect.soft(pic.drawn.length, `${at}: has words`).toBeGreaterThan(3);
    expect.soft(pic.w, `${at}: wide enough to be sharp`).toBeGreaterThanOrEqual(1080);
    expect.soft(pic.alt, `${at}: description`).not.toMatch(/\bNaN\b|undefined/);
    expect.soft(pic.drawn.filter((d) => /\bNaN\b|undefined|Infinity|\[object|^null$/.test(d.s)).map((d) => d.s), `${at}: junk`).toEqual([]);
    expect.soft(pic.drawn.filter((d) => d.l < -1 || d.r > pic.w + 1 || d.y < 0 || d.y > pic.h + 1).map((d) => d.s), `${at}: cut off`).toEqual([]);
    expect.soft(pic.drawn.some((d) => /draftyinhere\.com/.test(d.s)), `${at}: says where it's from`).toBe(true);
  }
  await page.locator(".share-close").click();
}

/** Pages with nothing to share, on purpose. */
const NO_SHARE = ["live/bonus", "live/fixtures", "moves/checker", "moves/partners", "moves/suggestions", "moves/players", "draft/origins", "draft/day", "player/1"];

test.describe("Share pictures", () => {
  for (const p of PAGES.filter((x) => !NO_SHARE.includes(x)))
    test(`SHARE-01 Every Share button makes a sharp picture in every size, with no words cut off, no junk, and the site's address on it @ ${p}`, async ({ site, page }) => {
      test.setTimeout(90_000);
      await watchWords(page);
      await site.open(p, { scene: p.startsWith("live") ? SCENES["Saturday afternoon"] : undefined });
      await expect(page.locator("main .share-btn").first()).toBeVisible();
      const n = await page.locator("main .share-btn").count();
      for (let i = 0; i < n; i++) await everySize(page, i, `button ${i + 1}`);
      expect(site.errors).toEqual([]);
    });
  for (const s of ["Awkward names", "Season over", "Between gameweeks", "All over, not confirmed yet"])
    test(`SHARE-02 Pictures hold up with very long names and at every stage of a gameweek @ ${s}`, async ({ site, page }) => {
      test.setTimeout(90_000);
      await watchWords(page);
      await site.open("live/matches", { scene: SCENES[s] });
      for (const p of ["live/matches", "league/table"]) {
        await site.go(p);
        await expect(page.locator("main .share-btn").first()).toBeVisible();
        for (let i = 0; i < Math.min(3, await page.locator("main .share-btn").count()); i++) await everySize(page, i, `${p} button ${i + 1}`);
      }
    });
  test("SHARE-03 The pages with nothing to share have no Share button, and every other page has one", async ({ site, page }) => {
    await site.open(PAGES[0]);
    for (const p of PAGES) {
      await site.go(p);
      if (NO_SHARE.includes(p)) expect.soft(await page.locator("main .share-btn").count(), p).toBe(0);
      else await expect.soft(page.locator("main .share-btn").first(), p).toBeVisible();
    }
  });
});

test.describe("The share sheet", () => {
  const open = async (page: Page) => {
    await page.locator("main .share-btn").first().click();
    await expect(page.locator(".share-preview img")).toBeVisible();
  };
  test("SHEET-01 Save image downloads the picture with a sensible name", async ({ site, page }) => {
    await site.open("league/table");
    await open(page);
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByText("Save image").click()]);
    expect(file.suggestedFilename()).toMatch(/^[a-z0-9-]+\.png$/);
  });
  test("SHEET-02 Escape closes it and puts you back on the Share button", async ({ site, page }) => {
    await site.open("league/table");
    await open(page);
    await page.keyboard.press("Escape");
    await expect(page.locator(".share-sheet")).toHaveCount(0);
    await expect(page.locator("main .share-btn").first()).toBeFocused();
  });
  test("SHEET-03 The browser's Back closes it", async ({ site, page }) => {
    await site.open("league/power");
    await site.go("league/table");
    await open(page);
    await page.goBack();
    await expect(page.locator(".share-sheet")).toHaveCount(0);
  });
  test("SHEET-04 On a phone, Share hands the picture over, and changing your mind isn't treated as an error", async ({ site, page }) => {
    await page.addInitScript(() => {
      navigator.canShare = () => true;
      navigator.share = async (d) => {
        (window as unknown as { sent: unknown }).sent = { type: d!.files![0].type, size: d!.files![0].size };
        throw new DOMException("x", "AbortError");
      };
    });
    await site.open("league/table");
    await open(page);
    await page.locator("button.share-action").click();
    const sent = await page.evaluate(() => (window as unknown as { sent: { type: string; size: number } }).sent);
    expect(sent.type).toBe("image/png");
    expect(sent.size).toBeGreaterThan(10_000);
    await expect(page.locator(".share-sheet .notice.error")).toHaveCount(0);
  });
  test("SHEET-05 If the phone refuses to share, it says to save the picture instead", async ({ site, page }) => {
    await page.addInitScript(() => {
      navigator.canShare = () => true;
      navigator.share = async () => {
        throw new DOMException("x", "NotAllowedError");
      };
    });
    await site.open("league/table");
    await open(page);
    await page.locator("button.share-action").click();
    await expect(page.locator(".share-sheet .notice.error")).toContainText(/save/i);
  });
  test("SHEET-06 Where sharing isn't possible, only Save image is offered", async ({ site, page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
    await site.open("league/table");
    await open(page);
    await expect(page.locator("button.share-action")).toHaveCount(0);
    await expect(page.getByText("Save image")).toBeVisible();
  });
});
