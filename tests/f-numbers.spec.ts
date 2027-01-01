import type { Page } from "@playwright/test";
import { expect, saved, test, type Body } from "./harness";

/**
 * The sums done a second time, straight from FPL's raw data, without using
 * any of the site's own code, and compared with what's on the page.
 */
const league = saved("league").data;
const names = new Map<number, string>(league.league_entries.map((e: Body) => [e.id, e.entry_name]));
const entry = new Map<number, number>(league.league_entries.map((e: Body) => [e.id, e.entry_id]));
const ids = [...names.keys()];
const done = league.matches.filter((m: Body) => m.finished);
/** Everyone's results: gameweek, opponent, for, against. */
const results = new Map(
  ids.map((id) => [
    id,
    done.flatMap((m: Body) =>
      m.league_entry_1 === id
        ? [{ gw: m.event, them: m.league_entry_2, f: m.league_entry_1_points, a: m.league_entry_2_points }]
        : m.league_entry_2 === id
          ? [{ gw: m.event, them: m.league_entry_1, f: m.league_entry_2_points, a: m.league_entry_1_points }]
          : [],
    ) as { gw: number; them: number; f: number; a: number }[],
  ]),
);
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const line = (id: number) => {
  const r = results.get(id)!;
  const w = r.filter((x) => x.f > x.a).length;
  const d = r.filter((x) => x.f === x.a).length;
  return { id, w, d, l: r.length - w - d, pts: 3 * w + d, f: sum(r.map((x) => x.f)), a: sum(r.map((x) => x.a)) };
};
const table = ids.map(line).sort((x, y) => y.pts - x.pts || y.f - x.f);
const median = (n: number[]) => {
  const s = [...n].sort((a, b) => a - b);
  return (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const gwMedian = new Map([...Array(18)].map((_, i) => [i + 1, median(ids.map((id) => results.get(id)!.find((r) => r.gw === i + 1)!.f))]));

/** The rows of a table as lists of words. */
const rows = (page: Page, i = 0) =>
  page.locator("main table").nth(i).locator("tbody tr").evaluateAll((trs) => trs.map((tr) => [...tr.children].map((c) => (c as HTMLElement).innerText.replace(/\s+/g, " ").trim())));
/** The short name a manager goes by on the site, from the picker. */
const labels = async (page: Page) =>
  new Map(await page.locator(".team-picker option").evaluateAll((o) => o.map((x) => [Number((x as HTMLOptionElement).value), x.textContent!.trim()] as [number, string])));

test.describe("The numbers, worked out again from FPL's raw data", () => {
  test("SUMS-01 League table: order, points, won, drawn, lost, for and against", async ({ site, page }) => {
    await site.open("league/table");
    const shown = await rows(page);
    expect(shown).toHaveLength(14);
    for (const [i, t] of table.entries()) {
      const words = shown[i].join(" ");
      expect.soft(words, `place ${i + 1}`).toContain(names.get(t.id)!.replace(/\s+/g, " ").trim().slice(0, 8));
      const nums = shown[i].filter((c) => /^[+-]?\d+$/.test(c)).map(Number);
      for (const n of [t.pts, t.w, t.d, t.l, t.f]) expect.soft(nums, `${names.get(t.id)}: ${n}`).toContain(n);
    }
  });
  test("SUMS-02 Every score FPL has is the sum of that manager's starting eleven, all 252 of them", () => {
    for (let gw = 1; gw <= 18; gw++) {
      const week = saved(`gw_${gw}`).data;
      for (const id of ids) {
        const total = sum(week.squads[entry.get(id)!].played.map((p: number) => week.points[p] ?? 0));
        expect.soft(total, `GW${gw} ${names.get(id)}`).toBe(results.get(id)!.find((r) => r.gw === gw)!.f);
      }
    }
  });
  test("SUMS-03 Records: highest and lowest scores, and the biggest win", async ({ site }) => {
    await site.open("stats/records");
    const all = [...results.values()].flat().map((r) => r.f).sort((a, b) => a - b);
    const words = await site.words();
    const part = (title: string) => words.split(title)[1].split(/\n\s*\n/).slice(0, 30).join(" ");
    const nums = (title: string, n: number) => [...part(title).matchAll(/GW\d+\s+\+?(\d+)/g)].slice(0, n).map((m) => Number(m[1]));
    expect(nums("Highest scores", 5)).toEqual(all.slice(-5).reverse());
    expect(nums("Lowest scores", 5)).toEqual(all.slice(0, 5));
    const wins = [...results.values()].flat().map((r) => r.f - r.a).sort((a, b) => b - a);
    expect(nums("Biggest wins", 5)).toEqual(wins.slice(0, 5));
  });
  test("SUMS-04 Luck: wins your scores deserved, wins you got, and the gap", async ({ site, page }) => {
    await site.open("stats/luck");
    const shown = await rows(page);
    const label = await labels(page);
    for (const id of ids) {
      const row = shown.find((r) => r[0] === label.get(entry.get(id)!)?.replace(/^Me \((.*)\)$/, "$1"))!;
      const deserved = results.get(id)!.filter((r) => r.f > gwMedian.get(r.gw)!).length;
      const won = line(id).w;
      expect.soft(row.slice(1, 4).map(Number), row[0]).toEqual([deserved, won, won - deserved]);
    }
  });
  test("SUMS-05 Head to head: meetings, points and the every-week score, for all 91 pairs", async ({ site, page }) => {
    test.setTimeout(60_000);
    await site.open("league/h2h");
    for (const [i, a] of ids.entries())
      for (const b of ids.slice(i + 1)) {
        await site.go(`league/h2h?a=${entry.get(a)}&b=${entry.get(b)}`);
        const met = results.get(a)!.filter((r) => r.them === b);
        const score = [met.filter((r) => r.f > r.a).length, met.filter((r) => r.f < r.a).length];
        const ahead = [0, 0];
        for (const r of results.get(a)!) {
          const o = results.get(b)!.find((x) => x.gw === r.gw)!.f;
          if (r.f > o) ahead[0]++;
          if (r.f < o) ahead[1]++;
        }
        const pair = `${names.get(a)} v ${names.get(b)}`;
        await expect.soft(page.locator(".rival-every-num"), pair).toHaveText(`${ahead[0]} – ${ahead[1]}`);
        expect.soft((await page.locator(".h2h-score").innerText()).match(/\d+/g)!.map(Number), pair).toEqual(score);
        if (met.length > 0) expect.soft(await site.words(), pair).toContain(`points ${sum(met.map((r) => r.f))}–${sum(met.map((r) => r.a))}`);
      }
  });
  test("SUMS-06 Manager pages: record, points, high, low, average, lucky wins and unlucky losses, for all 14", async ({ site }) => {
    await site.open("manager/1412");
    for (const id of ids) {
      await site.go(`manager/${entry.get(id)}`);
      const words = (await site.words()).replace(/\s*\n\s*/g, "|");
      const t = line(id);
      const r = results.get(id)!;
      const lucky = r.filter((x) => x.f < gwMedian.get(x.gw)! && x.f > x.a).length;
      const unlucky = r.filter((x) => x.f > gwMedian.get(x.gw)! && x.f < x.a).length;
      for (const want of [
        `${t.w}-${t.d}-${t.l}|Record`, `${t.pts}|Points`, `${t.f}|Scored`, `${Math.max(...r.map((x) => x.f))}|Highest`, `${Math.min(...r.map((x) => x.f))}|Lowest`,
        `${(t.f / r.length).toFixed(1)}|Average`, `|${lucky}|Lucky wins`, `|${unlucky}|Unlucky losses`,
      ])
        expect.soft(words, names.get(id)).toContain(want);
    }
  });
  test("SUMS-07 Draft: \"in the squad now\" counts picks who left and came back, for all 14", async ({ site }) => {
    const owner = new Map(saved("ownership").data.element_status.map((e: Body) => [e.element, e.owner]));
    await site.open("manager/1412");
    for (const id of ids) {
      await site.go(`manager/${entry.get(id)}`);
      const still = saved("draft").data.choices.filter((c: Body) => c.entry === entry.get(id) && owner.get(c.element) === entry.get(id)).length;
      expect.soft(Number(/(\d+) (?:are|is) in the squad now/.exec(await site.words())?.[1]), names.get(id)).toBe(still);
    }
  });
  test("SUMS-08 \"Left on the bench\" is the same number on manager pages and on Stats > Lineups", async ({ site, page }) => {
    await site.open("stats/lineups");
    await expect(page.locator("main table").first()).toBeVisible();
    const left = new Map((await rows(page)).map((r) => [r.find((c) => /[a-z]/i.test(c))!.replace(/^\d+ ?/, ""), r[r.findIndex((c) => c.endsWith("%")) + 1]]));
    const label = await labels(page);
    for (const id of ids) {
      await site.go(`manager/${entry.get(id)}`);
      const who = label.get(entry.get(id)!)!.replace(/^Me \((.*)\)$/, "$1");
      expect.soft(/(\d+)\s*\nLeft on bench/.exec(await site.words())?.[1], who).toBe(left.get(who));
    }
  });
  test("SUMS-09 Waivers: a player signed twice in one week has his points counted once", async ({ site, page }) => {
    await site.open("moves/waivers");
    await page.getByRole("button", { name: /Show all 13\d/ }).click();
    const list = [...(await site.words()).matchAll(/(\w+(?: \w)? signed [^\n]+)\n+(GW\d+)[^\n]* (\d+) pts? since/g)];
    expect(list.length).toBeGreaterThan(120);
    const scoring = list.filter((m) => m[3] !== "0").map((m) => `${m[1]} ${m[2]}`);
    expect(new Set(scoring).size).toBe(scoring.length);
    const daire = (await rows(page)).find((r) => r[0] === "Daire")!;
    expect(daire[1]).toBe("129");
  });
  test("SUMS-10 Live table: each manager's points and total, with this week's scores as they stand", async ({ site, page }) => {
    const live = saved("live_19").data;
    const now = new Map(ids.map((id) => [id, sum(live.picks[entry.get(id)!].picks.filter((p: Body) => p.position <= 11).map((p: Body) => live.elements[p.element]?.points ?? 0))]));
    const want = ids.map((id) => {
      const m = league.matches.find((x: Body) => x.event === 19 && (x.league_entry_1 === id || x.league_entry_2 === id));
      const other = m.league_entry_1 === id ? m.league_entry_2 : m.league_entry_1;
      const [f, a] = [now.get(id)!, now.get(other)!];
      return { id, pts: line(id).pts + (f > a ? 3 : f === a ? 1 : 0), f: line(id).f + f, score: `${f}-${a}` };
    }).sort((x, y) => y.pts - x.pts || y.f - x.f);
    // A starter who missed a match that's over will be replaced, which the site already counts. The unit tests cover that, so his match is left out here.
    const over = new Set(live.fixtures.filter((f: Body) => f.finished || f.finishedProvisional).flatMap((f: Body) => [f.teamH, f.teamA]));
    const team = new Map(saved("players").data.players.map((p: Body) => [p.id, p.teamId]));
    const subs = new Set(ids.filter((id) => live.picks[entry.get(id)!].picks.some((p: Body) => p.position <= 11 && over.has(team.get(p.element)) && !live.elements[p.element]?.minutes)));
    const opponent = (id: number) => league.matches.filter((x: Body) => x.event === 19).flatMap((x: Body) => (x.league_entry_1 === id ? [x.league_entry_2] : x.league_entry_2 === id ? [x.league_entry_1] : []))[0];
    await site.open("live/table");
    const shown = await rows(page);
    for (const [i, w] of want.entries()) {
      const words = shown[i].join(" ").replace(/–/g, "-");
      expect.soft(words, `place ${i + 1}`).toContain(names.get(w.id)!.replace(/\s+/g, " ").trim().slice(0, 8));
      if (!subs.has(w.id) && !subs.has(opponent(w.id))) expect.soft(words).toContain(w.score);
      expect.soft(shown[i]).toContain(String(w.pts));
    }
  });
});
