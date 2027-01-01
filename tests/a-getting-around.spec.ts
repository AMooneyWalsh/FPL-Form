import { ME, PAGES, expect, test } from "./harness";

const tab = "nav.tabs a[aria-current=page]";
const chip = ".subnav a[aria-current=page]";

test.describe("Menu", () => {
  test.beforeEach(({ site }) => site.open("league/table"));
  const open = (page: import("@playwright/test").Page) => page.getByRole("button", { name: /Menu/ }).click();

  test("MENU-01 Lists every page and marks the one you're on", async ({ page }) => {
    await open(page);
    await expect(page.locator(".menu-item")).toHaveCount(PAGES.length - 2);
    await expect(page.locator(".menu-item.current .menu-label")).toHaveText("Table");
  });
  test("MENU-02 Escape closes it and puts you back on the menu button", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Escape");
    await expect(page.locator(".menu-sheet")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Menu/ })).toBeFocused();
  });
  test("MENU-03 Tapping outside closes it", async ({ page }) => {
    await open(page);
    await page.mouse.click(5, 800);
    await expect(page.locator(".menu-sheet")).toHaveCount(0);
  });
  test("MENU-04 Tapping the page you're already on closes it", async ({ page }) => {
    await open(page);
    await page.locator(".menu-item.current").click();
    await expect(page.locator(".menu-sheet")).toHaveCount(0);
  });
  test("MENU-05 The browser's Back closes it", async ({ page, site }) => {
    await site.go("league/power");
    await open(page);
    await page.goBack();
    await expect(page.locator(".menu-sheet")).toHaveCount(0);
  });
  test("MENU-06 The Tab key stays inside it, both ways", async ({ page }) => {
    await open(page);
    const inside = () => page.evaluate(() => !!document.activeElement?.closest(".menu-sheet"));
    await page.keyboard.press("Shift+Tab");
    expect(await inside()).toBe(true);
    await page.keyboard.press("Tab");
    expect(await inside()).toBe(true);
  });
  test("MENU-07 The page behind doesn't scroll", async ({ page }) => {
    await open(page);
    await page.mouse.move(20, 400);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
});

test.describe("Tabs, links and titles", () => {
  test("NAV-01 The bare address opens Live while games are on", async ({ site, page }) => {
    await site.open("");
    await expect(page.locator(tab)).toHaveText(/Live/);
  });
  for (const [old, t, c] of [
    ["table", "League", "Table"],
    ["trades", "Moves", "Trades"],
    ["waivers", "Moves", "Waivers"],
    ["players", "Moves", "Journeys"],
    ["league/luck", "Stats", "Luck"],
    ["league/records", "Stats", "Records"],
    ["league/scoring", "Stats", "Scoring"],
    ["league/injuries", "Stats", "Injuries"],
  ])
    test(`NAV-02 Links from before the site was rearranged still land on the right page @ ${old}`, async ({ site, page }) => {
      await site.open(old);
      await expect(page.locator(tab)).toHaveText(new RegExp(t));
      await expect(page.locator(chip)).toHaveText(c);
    });
  for (const link of [
    "nonsense", "league/nonsense", "stats/xyz", "moves/%3Cscript%3E", "live/0", "draft//", "LEAGUE/TABLE", "live/matches/", "?a=1",
    "live/matches?gw=99", "live/matches?gw=abc", "live/table?gw=0",
    "league/h2h?a=abc&b=-1", "league/h2h?a=1412&b=1412", "league/h2h?a=999999&b=1412",
    "league/form?from=9&to=3", "league/form?from=0&to=99", "league/form?from=abc", "league/form?from=18&to=18",
    "league/recap?gw=99", "league/recap?gw=0", "league/recap?gw=abc", "league/recap?gw=19",
    "moves/checker?from=1&with=2&give=x&get=y", "moves/checker?with=1412", "moves/checker?from=1412&with=1412", "moves/trades?trade=1",
    "manager/0", "manager/abc", "manager/", "manager", "player/0", "player/abc", "player/99999", "player", "styleguide",
  ])
    test(`NAV-03 A wrong or broken link never gives a blank page, an error or junk words @ ${link}`, async ({ site }) => {
      await site.open(link);
      const words = (await site.words()).replace(/Updated.*/s, "").trim();
      expect(words.length).toBeGreaterThan(30);
      expect(words).not.toMatch(/\bNaN\b|undefined|Infinity|\[object/);
      expect(site.errors).toEqual([]);
    });
  test("NAV-04 Every page has its own browser title", async ({ site, page }) => {
    await site.open(PAGES[0]);
    const titles = new Set<string>();
    for (const p of PAGES) {
      await site.go(p);
      await page.waitForTimeout(30);
      titles.add(await page.title());
    }
    expect(titles.size).toBe(PAGES.length);
  });
  test("NAV-05 Back on a player's page opened from a shared link goes to the site, not away from it", async ({ site, page }) => {
    await site.open("player/1");
    await page.locator(".back-link").click();
    await expect(page).toHaveURL(/localhost:4173\/#\/$/);
  });
  test("NAV-06 The chosen section is never half hidden in the row of sections", async ({ site, page }) => {
    await site.open(PAGES[0]);
    for (const p of PAGES.slice(0, -2)) {
      await site.go(p);
      const [l, r] = await page.locator(chip).evaluate((e) => {
        const x = e.getBoundingClientRect();
        return [x.left, window.innerWidth - x.right];
      });
      expect.soft(Math.min(l, r), p).toBeGreaterThanOrEqual(8);
      const wrap = await page.locator(".subnav-wrap").getAttribute("class");
      if (wrap?.includes("more-left")) expect.soft(l, `${p} under the left fade`).toBeGreaterThanOrEqual(38);
    }
  });
});

test.describe("Search", () => {
  const typed = async (page: import("@playwright/test").Page, q: string) => {
    await page.getByRole("button", { name: /Search players/ }).click();
    await page.locator(".search").fill(q);
  };
  for (const [q, hit] of [
    ["odegaard", "Ødegaard"], ["gyokeres", "Gyökeres"], ["sesko", "Šeško"], ["ekitike", "Ekitiké"], ["adam", "Adam Mooney"], ["ADAM", "Adam Mooney"],
    ["  haaland  ", "Haaland"], ["ruairi", "Ruairi"], ["gyok hate", "Adam Mooney"], ["barry 🙌", "Daire"], ["ars", "ARS"],
    ["o'rourke", "O'Rourke"], ["N.Jackson", "Jackson"], ["n jackson", "Jackson"], ["bruno fernandes", "Fernandes"], ["van dijk", "Virgil"],
    ["le fee", "Fée"], ["oreilly", "O'Reilly"], ["o’reilly", "O'Reilly"],
  ])
    test(`FIND-01 Finds the name however people type it: no accents, capitals, spaces, full stops or apostrophes needed @ ${q.trim()}`, async ({ site, page }) => {
      await site.open("league/table");
      await typed(page, q);
      await expect(page.locator(".search-hits")).toContainText(hit);
    });
  test("FIND-02 Nonsense says nobody matches, and a blank box says nothing", async ({ site, page }) => {
    await site.open("league/table");
    await typed(page, "zzzz<b>");
    await expect(page.locator(".search-sheet .notice")).toContainText("No player");
    await page.locator(".search").fill("   ");
    await expect(page.locator(".search-sheet .notice, .search-hits li")).toHaveCount(0);
  });
  test("FIND-03 Enter opens the top result", async ({ site, page }) => {
    await site.open("league/table");
    await typed(page, "haaland");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/player\/\d+/);
    await expect(page.locator("main")).toContainText("Haaland");
  });
  test("FIND-04 Escape closes it", async ({ site, page }) => {
    await site.open("league/table");
    await typed(page, "a");
    await page.keyboard.press("Escape");
    await expect(page.locator(".search-sheet")).toHaveCount(0);
  });
  test("FIND-05 The browser's Back closes it", async ({ site, page }) => {
    await site.open("league/table");
    await site.go("league/power");
    await typed(page, "a");
    await page.goBack();
    await expect(page.locator(".search-sheet")).toHaveCount(0);
  });
});

test.describe("Whose team you are", () => {
  test("TEAM-01 A first visit asks which team is yours, and remembers", async ({ site, page }) => {
    await site.open("league/table", { team: null });
    await expect(page.locator(".welcome option")).toHaveCount(15);
    await page.locator(".welcome select").selectOption(String(ME));
    await page.reload();
    await expect(page.locator(".team-picker.compact select")).toHaveValue(String(ME));
    await expect(page.locator(".welcome")).toHaveCount(0);
  });
  test("TEAM-02 \"Just having a look\" stops asking and highlights nobody", async ({ site, page }) => {
    await site.open("league/table", { team: null });
    await page.getByText("I'm just having a look").click();
    await page.reload();
    await expect(page.locator("footer.footer-row")).toBeVisible();
    await expect(page.locator(".welcome, .is-mine, tr.mine")).toHaveCount(0);
  });
  test("TEAM-03 A saved team that isn't in the league asks again", async ({ site, page }) => {
    await site.open("league/table", { team: 999999 });
    await expect(page.locator(".welcome")).toBeVisible();
  });
  test("TEAM-04 Works with the browser's storage blocked", async ({ site, page }) => {
    await page.addInitScript(() => {
      for (const k of ["localStorage", "sessionStorage"])
        Object.defineProperty(window, k, { get() { throw new Error("blocked"); } });
    });
    await site.open("moves/trades", { team: null });
    await page.locator(".welcome select").selectOption(String(ME));
    await expect(page.locator(".welcome")).toHaveCount(0);
    await site.go("live/matches");
    await page.locator(".share-btn").nth(1).click();
    await expect(page.locator(".share-preview img")).toBeVisible();
    expect(site.errors).toEqual([]);
  });
  test("TEAM-05 With no team picked, every page still works and none of them says \"your team\" about nobody", async ({ site }) => {
    await site.open(PAGES[0], { team: "looking" });
    for (const p of PAGES) {
      await site.go(p);
      const words = await site.words();
      expect.soft(words, p).not.toMatch(/\bNaN\b|undefined|\byour (squad|score|xi)\b/i);
    }
    expect(site.errors).toEqual([]);
  });
});
