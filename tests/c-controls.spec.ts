import type { Page } from "@playwright/test";
import { expect, test } from "./harness";

const main = (page: Page) => page.locator("main");
const chip = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const squads = (page: Page) => page.locator(".tc-chips");
const query = (page: Page) => new URLSearchParams(page.url().split("?")[1]);

test.describe("League pages", () => {
  test("LEAGUE-01 Form: last 3, 5, 10 and all change the table, the sentence and the link", async ({ site, page }) => {
    await site.open("league/form");
    for (const [name, words] of [["Last 3", "GW16 to GW18"], ["Last 5", "GW14 to GW18"], ["Last 10", "GW9 to GW18"], ["All", "GW1 to GW18"]]) {
      await chip(page, name).click();
      await expect(main(page)).toContainText(words);
    }
  });
  test("LEAGUE-02 Form: a link to a run of weeks opens that run, and From can't end up after To", async ({ site, page }) => {
    await site.open("league/form?from=4&to=8");
    await expect(main(page)).toContainText("GW4 to GW8");
    await main(page).locator("select").first().selectOption({ label: "GW12" });
    await expect(main(page)).toContainText("just GW12");
  });
  test("LEAGUE-03 Table: following another manager's position, by the picker or by tapping their name", async ({ site, page }) => {
    await site.open("league/table");
    await main(page).locator("select").selectOption({ label: "Peter" });
    await expect(main(page)).toContainText(/Peter: 7th/);
    await main(page).locator("svg .pick-team", { hasText: "Joe" }).first().click({ force: true });
    await expect(main(page)).toContainText(/Joe: \d+(st|nd|rd|th)/);
  });
  test("LEAGUE-04 Table: names on the chart work from the keyboard", async ({ site, page }) => {
    await site.open("league/table");
    await main(page).locator("svg .pick-team", { hasText: "Joe" }).first().focus();
    await page.keyboard.press("Enter");
    await expect(main(page)).toContainText(/Joe: \d+(st|nd|rd|th)/);
  });
  test("LEAGUE-05 Table: stepping back stops at gameweek 1", async ({ site, page }) => {
    await site.open("league/table");
    const back = page.getByRole("button", { name: "Previous gameweek" });
    for (let i = 0; i < 17; i++) await back.click();
    await expect(back).toBeDisabled();
  });
  test("LEAGUE-06 Odds: another manager and an earlier week both show their own numbers", async ({ site, page }) => {
    await site.open("league/odds");
    await main(page).locator("select").first().selectOption({ label: "Ross" });
    await expect(main(page)).toContainText("Ross: 21 points after GW18");
    await page.getByRole("button", { name: "Previous gameweek" }).click();
    await expect(main(page)).toContainText("after GW17");
  });
  test("LEAGUE-07 Odds: the same every time you open the page", async ({ site, page }) => {
    await site.open("league/odds");
    await expect(main(page)).toContainText("%");
    const odds = async () => (await main(page).locator("table").allInnerTexts()).join();
    const first = await odds();
    await page.reload();
    await expect(page.locator("footer.footer-row")).toBeVisible();
    await expect.poll(odds).toBe(first);
  });
  test("LEAGUE-08 Head to head: changing either manager changes the page and the link, and you can't pick the same one twice", async ({ site, page }) => {
    await site.open("league/h2h");
    const pick = main(page).locator("select");
    await pick.nth(0).selectOption({ label: "Ross" });
    await pick.nth(1).selectOption({ label: "Ruairi M" });
    await expect(page).toHaveURL(/a=\d+&b=\d+/);
    await expect(main(page)).toContainText("If they'd played every week");
    expect(await pick.nth(1).locator("option").allInnerTexts()).not.toContain("Ross");
  });
  test("LEAGUE-09 Recap: stepping back changes the week and the link, with a way back to the latest", async ({ site, page }) => {
    await site.open("league/recap");
    await page.getByRole("button", { name: "Previous gameweek" }).click();
    await page.getByRole("button", { name: "Previous gameweek" }).click();
    await expect(page).toHaveURL(/gw=16/);
    await expect(main(page)).toContainText("Back to gameweek 18");
  });
  test("LEAGUE-10 Recap: every finished week opens from its link", async ({ site, page }) => {
    await site.open("league/recap");
    for (let gw = 1; gw <= 18; gw++) {
      await site.go(`league/recap?gw=${gw}`);
      await expect(page.locator(".gw-picker strong")).toHaveText(`Gameweek ${gw}`);
      expect.soft(await site.words()).not.toMatch(/\bNaN\b|undefined/);
    }
  });
  test("LEAGUE-11 Every manager page and every one of the 91 head to heads opens with no junk and nothing off the side", async ({ site, page }) => {
    test.setTimeout(90_000);
    await site.open("league/h2h");
    const ids = (await page.locator(".team-picker option").evaluateAll((o) => o.map((x) => Number((x as HTMLOptionElement).value)))).filter((n) => n > 0);
    expect(ids).toHaveLength(14);
    const look = async (link: string) => {
      await site.go(link);
      const words = await site.words();
      expect.soft(words, link).not.toMatch(/\bNaN\b|undefined|\[object|Someone\b/);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), link).toBeLessThanOrEqual(0);
    };
    for (const a of ids) await look(`manager/${a}`);
    for (const a of ids) for (const b of ids) if (a < b) await look(`league/h2h?a=${a}&b=${b}`);
    expect(site.errors).toEqual([]);
  });
});

test.describe("Stats pages", () => {
  test("STATS-01 Luck: last 3 only counts the last 3", async ({ site, page }) => {
    await site.open("stats/luck");
    await chip(page, "Last 3").first().click();
    await expect.poll(async () => Number(/Adam\s+(\d+)\s+(\d+)/.exec(await site.words())?.[1])).toBeLessThanOrEqual(3);
  });
  test("STATS-02 Luck: week by week for another manager", async ({ site, page }) => {
    await site.open("stats/luck");
    await page.getByLabel("Whose weeks").selectOption({ label: "Ross" });
    await expect.poll(async () => (await site.words()).split("Week by week")[1].replace(/\n/g, " ")).toMatch(/GW13\s*L\s*15/);
  });
  test("STATS-03 Scoring: Show all opens the full list and closes it again", async ({ site, page }) => {
    await site.open("stats/scoring");
    const rows = () => site.words().then((w) => w.length);
    await expect(page.getByRole("button", { name: "Show all 14" }).first()).toBeVisible();
    const few = await rows();
    await page.getByRole("button", { name: "Show all 14" }).first().click();
    expect(await rows()).toBeGreaterThan(few);
    await page.getByRole("button", { name: /fewer|less|top 5/i }).first().click();
    expect(await rows()).toBe(few);
  });
  test("STATS-04 Jump buttons land on the section, clear of the menu stuck to the top", async ({ site, page }) => {
    await site.open("stats/scoring");
    await page.locator(".on-this-page button", { hasText: "Overall" }).click();
    await page.waitForTimeout(900);
    const [head, menu] = await page.evaluate(() => [
      [...document.querySelectorAll("h2")].find((h) => h.textContent === "Overall")!.getBoundingClientRect().top,
      document.querySelector(".subnav-wrap")!.getBoundingClientRect().bottom,
    ]);
    expect(head).toBeGreaterThanOrEqual(menu - 1);
    expect(head).toBeLessThan(400);
  });
  test("STATS-05 Scoring: managers level on points share a place", async ({ site }) => {
    await site.open("stats/scoring");
    await expect.poll(async () => (await site.words()).split("Most assists")[1]).toMatch(/3\s+Michael[\s\S]*3\s+Joe[\s\S]*3\s+John/);
  });
});

test.describe("Moves pages", () => {
  test("MOVES-01 Trades: show all, then only one manager's", async ({ site, page }) => {
    await site.open("moves/trades");
    await page.getByRole("button", { name: /Show all 36/ }).click();
    expect(await page.locator("main article").count()).toBeGreaterThanOrEqual(36);
    await page.locator(".show-filter select").first().selectOption({ label: "Me (Adam)" });
    await expect(page.locator("main article")).toHaveCount(2);
    await page.locator(".show-filter select").first().selectOption({ label: "Jack" });
    await expect(main(page)).toContainText("Jack hasn't");
  });
  test("MOVES-02 The manager you filter by carries over to the other Moves pages", async ({ site, page }) => {
    await site.open("moves/trades");
    await page.locator(".show-filter select").first().selectOption({ label: "Ben" });
    await site.go("moves/waivers");
    await expect(page.locator(".show-filter select").first().locator("option:checked")).toHaveText("Ben");
  });
  test("MOVES-03 A link to one trade opens it, however old", async ({ site, page }) => {
    await site.open("moves/trades?trade=80537");
    await expect(page.locator("#trade-80537, main [aria-expanded=true]").first()).toBeVisible();
  });
  test("MOVES-04 Trade network: tapping a manager shows just their trades, by finger or keyboard", async ({ site, page }) => {
    await site.open("moves/trades");
    await page.locator("g[role=button][aria-label^=Darragh]").focus();
    await page.keyboard.press("Enter");
    await expect(main(page)).toContainText(/Darragh[^\n]*6/);
  });
  test("MOVES-05 Trade checker: a fair swap gives both teams' change, and the link carries the deal", async ({ site, page }) => {
    await site.open("moves/checker");
    await main(page).locator("select").selectOption({ label: "Ross" });
    await squads(page).nth(3).locator("button").first().click();
    await squads(page).nth(7).locator("button").first().click();
    await expect(main(page)).toContainText(/Your XI/i);
    await expect(page).toHaveURL(/give=\d+&get=\d+/);
  });
  test("MOVES-06 Trade checker: a keeper for a striker is refused, with the reason", async ({ site, page }) => {
    await site.open("moves/checker");
    await main(page).locator("select").selectOption({ label: "Ross" });
    await squads(page).nth(0).locator("button").first().click();
    await squads(page).nth(7).locator("button").first().click();
    await expect(main(page)).toContainText("positions don't match");
  });
  test("MOVES-07 Trade checker: changing partner keeps the players you'd send", async ({ site, page }) => {
    await site.open("moves/checker");
    await main(page).locator("select").selectOption({ label: "Ross" });
    await squads(page).nth(0).locator("button").first().click();
    await squads(page).nth(4).locator("button").first().click();
    await main(page).locator("select").selectOption({ label: "Ben" });
    await expect.poll(() => query(page).get("get") ?? "").toBe("");
    expect(query(page).get("give")).toBeTruthy();
  });
  test("MOVES-08 Trade checker: a player twice in a link counts once", async ({ site, page }) => {
    await site.open("moves/checker");
    await main(page).locator("select").selectOption({ label: "Ross" });
    await squads(page).nth(3).locator("button").first().click();
    await squads(page).nth(7).locator("button").first().click();
    const total = async () => /You get · [\d.]+/i.exec(await site.words())?.[0];
    await expect.poll(total).toBeTruthy();
    const once = await total();
    const q = query(page);
    await site.go("league/table");
    await site.go(`moves/checker?from=${q.get("from")}&with=${q.get("with")}&give=${q.get("give")},${q.get("give")}&get=${q.get("get")},${q.get("get")}`);
    await expect.poll(total).toBe(once);
  });
  test("MOVES-09 Trade checker: a link opened by the other manager is turned round for them", async ({ site, page }) => {
    await site.open("moves/checker?from=1412&with=1447&give=1&get=2", { team: 1447 });
    await expect(page).toHaveURL(/from=1447&with=1412/);
  });
  test("MOVES-10 Trade checker: if a player has moved since the link was made, it says so", async ({ site, page }) => {
    await site.open("moves/checker?from=1412&with=1447&give=1&get=2");
    await expect(main(page)).toContainText(/isn't in .* any more|aren't in .* any more/);
  });
  test("MOVES-11 Trade checker and partners ask who you are if you haven't picked a team", async ({ site, page }) => {
    await site.open("moves/checker", { team: "looking" });
    await expect(main(page)).toContainText("Pick both managers");
    await site.go("moves/partners");
    await expect(main(page)).toContainText("Pick a manager");
  });
  test("MOVES-12 Partners: works for another squad, and a suggestion opens in the checker ready filled", async ({ site, page }) => {
    await site.open("moves/partners");
    await main(page).locator("select").selectOption({ label: "Ross" });
    await expect(main(page)).toContainText("Ross's squad by position");
    await page.getByText("Open in the trade checker").first().click();
    await expect(main(page)).toContainText(/XI [+-]?\d/);
  });
  test("MOVES-13 Suggestions: each position button shows only that position", async ({ site, page }) => {
    await site.open("moves/suggestions");
    for (const pos of ["GKP", "DEF", "MID", "FWD"]) {
      await chip(page, pos).click();
      const heads = await page.locator(".sugg-head").allInnerTexts();
      expect(heads.length).toBeGreaterThan(0);
      for (const h of heads) expect(h).toContain(pos);
    }
  });
  test("MOVES-14 Suggestions: never says to drop someone rated as high as the player coming in", async ({ site, page }) => {
    await site.open("moves/suggestions");
    for (const card of await page.locator(".sugg-head").locator("xpath=..").all()) {
      const words = await card.innerText();
      const drop = /Drop[\s\S]*rated ([\d.]+)/.exec(words);
      if (drop) expect.soft(Number(drop[1]), words).toBeLessThan(Number(/\n([\d.]+)\n/.exec(words)?.[1]));
    }
  });
  test("MOVES-15 Journeys: search finds a player, junk says nobody, blank goes back to the list", async ({ site, page }) => {
    await site.open("moves/players");
    const box = main(page).locator("input.search");
    await box.fill("odegaard");
    await expect(main(page)).toContainText("Ødegaard");
    await box.fill("qqq");
    await expect(main(page)).toContainText("Nobody in the league has owned");
    await box.fill("");
    await expect(main(page)).toContainText("Most travelled");
  });
});

test.describe("Draft and people", () => {
  test("DRAFT-01 Redraft: Show more rounds gets to round 15", async ({ site, page }) => {
    await site.open("draft/redraft");
    const more = page.getByRole("button", { name: "Show more rounds" });
    while (await more.count()) await more.click();
    await expect(main(page)).toContainText("Round 15");
  });
  test("DRAFT-02 Steals and busts for one manager shows only their picks", async ({ site, page }) => {
    await site.open("draft/picks");
    await page.locator(".show-filter select").selectOption({ label: "Me (Adam)" });
    await expect(main(page)).toContainText(/Pick \d+/);
    await expect(main(page)).not.toContainText(/by (Ben|Daire|Jack)/);
  });
  test("PEOPLE-01 A manager's page links to this week's rivalry", async ({ site, page }) => {
    await site.open("manager/1412");
    await page.getByText(/the rivalry/).click();
    await expect(page).toHaveURL(/h2h\?a=1412&b=\d+/);
  });
  test("PEOPLE-02 The luck sentence counts wins missed or gained, never losses", async ({ site, page }) => {
    await site.open("manager/1412");
    await expect(main(page)).toContainText("1 fewer win than your scores deserved");
  });
  test("PEOPLE-03 Player pages open for every kind of player: never played, left the league, banned, keeper, star, longest name", async ({ site }) => {
    await site.open("player/1");
    const { saved } = await import("./harness");
    const all: { id: number; minutes: number; status: string; position: string; totalPoints: number; fullName: string }[] = saved("players").data.players;
    const pick = [
      ...all.filter((p) => p.minutes === 0).slice(0, 4),
      ...["u", "s", "i"].flatMap((s) => all.filter((p) => p.status === s).slice(0, 2)),
      ...all.filter((p) => p.position === "GKP" && p.minutes > 0).slice(0, 2),
      ...[...all].sort((a, b) => b.totalPoints - a.totalPoints).slice(0, 4),
      ...[...all].sort((a, b) => b.fullName.length - a.fullName.length).slice(0, 2),
      ...all.filter((p) => p.totalPoints < 0).slice(0, 2),
    ];
    for (const p of pick) {
      await site.go(`player/${p.id}`);
      const words = await site.words();
      expect.soft(words).toContain(p.fullName);
      expect.soft(words, p.fullName).not.toMatch(/\bNaN\b|undefined/);
    }
    expect(site.errors).toEqual([]);
  });
});
