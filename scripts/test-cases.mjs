/**
 * Writes docs/test-cases.md: every case the site is tested against, read from
 * the tests themselves, so the list and the tests can't drift apart.
 *
 *   npm run cases            write it
 *   npm run cases -- --check fail if it's out of date (part of `npm run check`, so CI does this)
 *
 * The parts that aren't generated live in docs/test-cases-intro.md (top) and
 * docs/test-cases-by-hand.md (bottom).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const OUT = "docs/test-cases.md";
const run = (...args) => execFileSync("npx", args, { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] });
const cell = (s) => s.replace(/\|/g, "\\|").replace(/</g, "&lt;");

/** Browser tests: [section, id, what should happen, file, the pages or values it's tried with]. */
function browserCases(config) {
  const report = JSON.parse(run("playwright", "test", "--list", "--reporter=json", ...(config ? ["-c", config] : [])));
  const cases = new Map();
  const walk = (suite, titles) => {
    for (const s of suite.suites ?? []) walk(s, s.title && !s.title.endsWith(".spec.ts") ? [...titles, s.title] : titles);
    for (const spec of suite.specs ?? []) {
      const m = /^([A-Z]+-\d+) (.*?)(?: @ (.*))?$/.exec(spec.title);
      if (!m) throw new Error(`"${spec.title}" in ${spec.file} needs a case number, like "MENU-01 What should happen".`);
      const [, id, text, variant] = m;
      const known = cases.get(id);
      if (known && known.text !== text) throw new Error(`${id} is used for two different cases.`);
      if (known && !variant) throw new Error(`${id} is used twice.`);
      const c = known ?? { section: titles[0], id, text, file: spec.file, variants: [] };
      if (variant) c.variants.push(variant);
      cases.set(id, c);
    }
  };
  for (const s of report.suites) walk(s, []);
  return [...cases.values()].sort((a, b) => a.file.localeCompare(b.file));
}

function table(cases) {
  const sections = Map.groupBy(cases, (c) => c.section);
  return [...sections]
    .map(
      ([title, list]) =>
        `### ${title}\n\nChecked in \`${list[0].file.startsWith("tests/") ? "" : "tests/"}${list[0].file}\`\n\n| Case | What should happen | Tried with |\n|---|---|---|\n` +
        list
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((c) => {
            const v = c.variants;
            const tried = v.length === 0 ? "" : v.length > 9 ? `${v.length} different: ${v.slice(0, 5).join(", ")} and more` : v.join(", ");
            return `| ${c.id} | ${cell(c.text)} | ${cell(tried)} |`;
          })
          .join("\n"),
    )
    .join("\n\n");
}

const browser = browserCases();
const live = browserCases("playwright.live.config.ts");
const tries = (list) => list.reduce((n, c) => n + Math.max(1, c.variants.length), 0);

const units = new Map();
for (const line of run("vitest", "list").split("\n").filter((l) => / > /.test(l))) {
  const [file, ...rest] = line.split(" > ");
  units.set(file, [...(units.get(file) ?? []), rest.join(": ")]);
}
const unitCount = [...units.values()].reduce((n, l) => n + l.length, 0);

const doc = `${readFileSync("docs/test-cases-intro.md", "utf8").trim()}

## How much is covered

| | Cases | Checks run |
|---|---|---|
| In a real browser, before every change goes live | ${browser.length} | ${tries(browser)} |
| On the real site, every morning | ${live.length} | ${tries(live)} |
| The sums and the server, before every change goes live | ${unitCount} | ${unitCount} |

## In a real browser, before every change goes live

${table(browser)}

## On the real site, every morning

${table(live)}

${readFileSync("docs/test-cases-by-hand.md", "utf8").trim()}

## The sums and the server

Checked before every change goes live. Each line is what should happen.

${[...units].sort(([a], [b]) => a.localeCompare(b)).map(([file, list]) => `<details><summary><code>${file}</code> (${list.length})</summary>\n\n${[...new Set(list)].map((t) => `- ${cell(t)}`).join("\n")}\n\n</details>`).join("\n\n")}
`;

if (process.argv.includes("--check")) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== doc) {
    console.error(`${OUT} doesn't match the tests. Run "npm run cases" and read the difference: each changed line is a change to what the site is expected to do.`);
    process.exit(1);
  }
  console.log(`${OUT} matches the tests (${browser.length + live.length + unitCount} cases).`);
} else {
  writeFileSync(OUT, doc);
  console.log(`Wrote ${OUT}: ${browser.length + live.length + unitCount} cases.`);
}
