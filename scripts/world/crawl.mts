// The every-league collector. Run by GitHub Actions each night
// (.github/workflows/world.yml); see docs/world.md.
//
//   npx tsx scripts/world/crawl.mts
//
// It keeps a working copy in WORLD_DIR (cached between runs by Actions) and
// writes every change to the D1 database, which is the permanent copy. If the
// cache is lost it reloads from D1. Each run does as much as it can within a
// time budget and D1's free daily write limit, then picks up where it left off.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  addHistory,
  leagueFrom,
  missingWeeks,
  movesFrom,
  picksFrom,
  tradesFrom,
  worldStats,
  type RawChoice,
  type RawDetails,
  type RawTrade,
  type RawTransaction,
  type WorldLeague,
  type WorldMove,
  type WorldPicks,
  type WorldTrade,
} from "../../shared/world.ts";

const API = "https://draft.premierleague.com/api/";
const USER_AGENT = "DraftyInHere/1.0 (+https://github.com/amooneywalsh/fpl-form)";
/** The season label, from wrangler.jsonc so it only needs changing in one place each August. */
const SEASON = process.env.SEASON ?? /"SEASON":\s*"([^"]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1] ?? "unknown";
const DIR = process.env.WORLD_DIR ?? ".world";
/** Requests a second to FPL, at most. */
const RATE = Number(process.env.WORLD_RATE ?? 12);
const CONCURRENCY = 8;
/** Stop starting new work after this long (Actions stops a job at 6 hours). */
const TIME_BUDGET_MS = Number(process.env.WORLD_MINUTES ?? 320) * 60_000;
/** D1's free plan allows 100,000 rows written a day; leave plenty of room for the site's own archive. */
const WRITE_BUDGET = Number(process.env.WORLD_WRITES ?? 60_000);
/** Stop if Cloudflare's own count for the whole database (site archive included) reaches this. */
const DAILY_CEILING = Number(process.env.WORLD_CEILING ?? 92_000);
/** D1 refuses a statement over 100 KB, so long values are written in pieces of this many characters. */
const CHUNK = Number(process.env.WORLD_CHUNK ?? 40_000);
/** Rows per write to D1. */
const FLUSH_ROWS = 4000;
/** Consecutive missing league ids before we assume we've passed the newest league. */
const END_GAP = 2000;
const D1_MODE = process.env.WORLD_D1 ?? "remote"; // remote | local | off
const D1_PERSIST = process.env.WORLD_D1_PERSIST;
/** Testing only: stop the first scan at this league id. */
const SCAN_LIMIT = Number(process.env.WORLD_SCAN_LIMIT ?? Infinity);

const started = Date.now();
const timeLeft = () => TIME_BUDGET_MS - (Date.now() - started);
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------------------------------------------------------- working copy

interface State {
  season: string;
  /** Next league id to look at in the first full scan, or null once done. */
  scanCursor: number | null;
  /** Highest league id seen. */
  maxId: number;
  /** League ids that exist but haven't drafted (checked again weekly). */
  inactive: number[];
  /** Last finished gameweek each weekly job has covered. */
  refreshed: number;
  trades: number;
  moves: number;
  /** D1 writes so far today: [YYYY-MM-DD, rows]. */
  writes: [string, number];
}

const fresh = (): State => ({ season: SEASON, scanCursor: 1, maxId: 0, inactive: [], refreshed: 0, trades: 0, moves: 0, writes: ["", 0] });

function load<T>(name: string, fallback: T): T {
  const f = join(DIR, `${name}.json.gz`);
  if (!existsSync(f)) return fallback;
  return JSON.parse(gunzipSync(readFileSync(f)).toString("utf8")) as T;
}

function save(name: string, value: unknown) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, `${name}.json.gz`), gzipSync(JSON.stringify(value)));
}

const toMap = <T,>(o: Record<string, T>) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const toObj = <T,>(m: Map<number, T>) => Object.fromEntries(m);

// ---------------------------------------------------------------- FPL

let lastStart = 0;
let active = 0;
let requests = 0;
const queue: (() => void)[] = [];

async function slot() {
  if (active >= CONCURRENCY) await new Promise<void>((r) => queue.push(r));
  active += 1;
  const wait = Math.max(0, lastStart + 1000 / RATE - Date.now());
  lastStart = Math.max(Date.now(), lastStart + 1000 / RATE);
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

function release() {
  active -= 1;
  queue.shift()?.();
}

/** GET from the Draft API. null for a 404 (no such league). Retries anything else a few times. */
async function get<T>(path: string): Promise<T | null> {
  for (let attempt = 0; ; attempt++) {
    await slot();
    try {
      requests += 1;
      const res = await fetch(API + path, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return null;
      if (res.ok) {
        const text = await res.text();
        if (text.trimStart()[0] === "{" || text.trimStart()[0] === "[") return JSON.parse(text) as T;
      }
      if (attempt >= 4) throw new Error(`HTTP ${res.status} for ${path}`);
      // Slow down on 429 or a server error.
      await new Promise((r) => setTimeout(r, (res.status === 429 ? 30_000 : 3000) * (attempt + 1)));
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
    } finally {
      release();
    }
  }
}

/** Runs `fn` over items with the request pool, stopping early when time runs out. */
async function each<T>(items: T[], fn: (x: T) => Promise<void>, label: string) {
  let done = 0;
  let i = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (i < items.length && timeLeft() > 0) {
      const x = items[i++];
      await fn(x);
      done += 1;
      if (done % 2000 === 0) log(`${label}: ${done}/${items.length} (${requests} requests)`);
    }
  });
  await Promise.all(workers);
  log(`${label}: ${done}/${items.length} done`);
  return done === items.length;
}

// ---------------------------------------------------------------- D1

function wrangler(args: string[]): string {
  const where = D1_MODE === "local" ? ["--local", ...(D1_PERSIST ? ["--persist-to", D1_PERSIST] : [])] : ["--remote"];
  return execFileSync("npx", ["wrangler", "d1", "execute", "drafty-archive", ...where, ...args], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
}

function sql(file: string) {
  if (D1_MODE === "off") return;
  wrangler(["--file", file, "--yes"]);
}

function query<T>(command: string): T[] {
  if (D1_MODE === "off") return [];
  const out = JSON.parse(wrangler(["--command", command, "--json"])) as { results: T[] }[];
  return out[0]?.results ?? [];
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS world_leagues (season TEXT NOT NULL, id INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (season, id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS world_picks (season TEXT NOT NULL, id INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (season, id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS world_trades (season TEXT NOT NULL, id INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (season, id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS world_moves (season TEXT NOT NULL, id INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (season, id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS world_stats (season TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (season, key)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS world_state (season TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS world_writes (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
`;

/**
 * Rows this collector has written on a UTC day, kept in D1 itself so the
 * count survives a crashed run or a lost cache (15-16 Dec 2026 it didn't,
 * and two runs wrote 60,000 rows each on one day).
 */
function writtenToday(day: string): number {
  try {
    return query<{ n: number }>(`SELECT n FROM world_writes WHERE day = ${q(day)}`)[0]?.n ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Rows written to the database today by everything (Cloudflare's own count,
 * a few minutes behind). null if the token can't read analytics.
 */
let cloudflareToday: number | null = null;
let analyticsWarned = false;
async function refreshCloudflareCount() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const db = /"database_id":\s*"([^"]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1];
  if (D1_MODE !== "remote" || !token || !account || !db) return;
  const day = new Date().toISOString().slice(0, 10);
  const gql = `{ viewer { accounts(filter: {accountTag: "${account}"}) { d1AnalyticsAdaptiveGroups(limit: 5, filter: {date: "${day}", databaseId: "${db}"}) { sum { rowsWritten } } } } }`;
  try {
    const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: gql }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json()) as { data?: { viewer: { accounts: { d1AnalyticsAdaptiveGroups: { sum: { rowsWritten: number } }[] }[] } } };
    const groups = body.data?.viewer.accounts[0]?.d1AnalyticsAdaptiveGroups;
    if (!groups) throw new Error(JSON.stringify(body).slice(0, 200));
    cloudflareToday = groups.reduce((n, g) => n + g.sum.rowsWritten, 0);
  } catch (e) {
    if (!analyticsWarned) log(`couldn't read Cloudflare's write count, using our own (${String(e).slice(0, 200)})`);
    analyticsWarned = true;
  }
}

/** INSERT OR REPLACE one row, in pieces if the value is too long for one statement. */
function upsert(table: string, key: [string, string], data: string): string[] {
  const now = q(new Date().toISOString());
  const where = `season = ${q(SEASON)}${key[0] === "season" ? "" : ` AND ${key[0]} = ${key[1]}`}`;
  const cols = key[0] === "season" ? "season, data, updated_at" : `season, ${key[0]}, data, updated_at`;
  const vals = key[0] === "season" ? `${q(SEASON)}` : `${q(SEASON)}, ${key[1]}`;
  const out = [`INSERT OR REPLACE INTO ${table} (${cols}) VALUES (${vals}, ${q(data.slice(0, CHUNK))}, ${now});`];
  for (let i = CHUNK; i < data.length; i += CHUNK) out.push(`UPDATE ${table} SET data = data || ${q(data.slice(i, i + CHUNK))} WHERE ${where};`);
  return out;
}

const TABLES = ["leagues", "picks", "trades", "moves"] as const;
type Table = (typeof TABLES)[number];

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const hash = (s: string) => createHash("sha1").update(s).digest("base64").slice(0, 12);

class Writer {
  private rows: string[] = [];
  private part = 0;
  constructor(
    private state: State,
    private hashes: Record<Table, Record<string, string>>,
  ) {}

  private today() {
    return new Date().toISOString().slice(0, 10);
  }

  budget() {
    const today = this.today();
    if (this.state.writes[0] !== today) this.state.writes = [today, writtenToday(today)];
    const ours = WRITE_BUDGET - this.state.writes[1];
    const everyone = cloudflareToday === null ? Infinity : DAILY_CEILING - cloudflareToday - (this.state.writes[1] - this.atCount);
    return Math.min(ours, everyone) - this.rows.length;
  }

  /** Our own count when Cloudflare's was last read, so rows written since aren't missed. */
  private atCount = 0;
  async refresh() {
    await refreshCloudflareCount();
    this.budget();
    this.atCount = this.state.writes[1];
  }

  /** Queues a row if it changed since it was last written. False when today's budget is spent. */
  put(table: Table, id: number, value: unknown): boolean {
    const data = JSON.stringify(value);
    const h = hash(data);
    if (this.hashes[table][id] === h) return true;
    if (this.budget() <= 0) return false;
    this.rows.push(...upsert(`world_${table}`, ["id", String(id)], data));
    this.hashes[table][id] = h;
    if (this.rows.length >= FLUSH_ROWS) this.flush();
    return true;
  }

  /** Small rows that don't count against the budget in any real way (stats, state). */
  raw(statement: string) {
    this.rows.push(statement);
  }

  flush() {
    if (!this.rows.length) return;
    this.budget(); // rolls the count over at midnight
    const n = this.rows.length;
    mkdirSync(DIR, { recursive: true });
    const file = join(DIR, `write-${process.pid}-${this.part++}.sql`);
    // The day's count goes in the same file, so it's written exactly when the rows are.
    const count = `INSERT INTO world_writes (day, n) VALUES (${q(this.state.writes[0])}, ${n}) ON CONFLICT(day) DO UPDATE SET n = n + ${n};`;
    writeFileSync(file, [...this.rows, count].join("\n"));
    sql(file);
    this.state.writes[1] += n;
    log(`wrote ${n} rows to D1 (${this.state.writes[1]} today by us${cloudflareToday === null ? "" : `, about ${cloudflareToday + this.state.writes[1] - this.atCount} in all`})`);
    this.rows = [];
    void this.refresh();
  }
}

/** If the working copy is gone (a new cache), reload it from D1 so nothing is fetched twice. */
function restoreFromD1(): boolean {
  const st = query<{ data: string }>(`SELECT data FROM world_state WHERE season = ${q(SEASON)}`);
  if (!st.length) return false;
  log("working copy missing: reloading from D1");
  save("state", JSON.parse(st[0].data));
  for (const t of TABLES) {
    const out: Record<string, unknown> = {};
    for (let offset = 0; ; offset += 5000) {
      const rows = query<{ id: number; data: string }>(`SELECT id, data FROM world_${t} WHERE season = ${q(SEASON)} ORDER BY id LIMIT 5000 OFFSET ${offset}`);
      for (const r of rows) out[r.id] = JSON.parse(r.data);
      if (rows.length < 5000) break;
    }
    save(t, out);
    // Everything just read is already in D1.
    save(`hash-${t}`, Object.fromEntries(Object.entries(out).map(([id, v]) => [id, hash(JSON.stringify(v))])));
    log(`restored ${Object.keys(out).length} ${t}`);
  }
  return true;
}

// ---------------------------------------------------------------- run

async function main() {
  if (D1_MODE !== "off") for (const s of SCHEMA.split(";").map((x) => x.trim()).filter(Boolean)) wrangler(["--command", s, "--yes"]);
  if (!existsSync(join(DIR, "state.json.gz")) && D1_MODE !== "off") restoreFromD1();

  let state = load<State>("state", fresh());
  if (state.season !== SEASON) state = fresh();
  const leagues = toMap(load<Record<string, WorldLeague>>("leagues", {}));
  const picks = toMap(load<Record<string, WorldPicks>>("picks", {}));
  const trades = toMap(load<Record<string, WorldTrade[]>>("trades", {}));
  const moves = toMap(load<Record<string, WorldMove[]>>("moves", {}));
  const hashes = Object.fromEntries(TABLES.map((t) => [t, load<Record<string, string>>(`hash-${t}`, {})])) as Record<Table, Record<string, string>>;
  const inactive = new Set(state.inactive);
  const w = new Writer(state, hashes);
  // Trust D1's count over the working copy's (the copy is lost if a run crashes).
  const day = new Date().toISOString().slice(0, 10);
  state.writes = [day, Math.max(state.writes[0] === day ? state.writes[1] : 0, writtenToday(day))];
  await w.refresh();

  const game = (await get<{ current_event: number; current_event_finished: boolean }>("game"))!;
  const current = { event: game.current_event, finished: game.current_event_finished };
  const lastFinished = game.current_event_finished ? game.current_event : game.current_event - 1;
  log(`GW${game.current_event} ${game.current_event_finished ? "finished" : "in progress"}; ${leagues.size} leagues known; ${w.budget()} writes left today`);

  /** Fetch one league's details and file it as active, inactive or gone. */
  const visit = async (id: number) => {
    const d = await get<RawDetails>(`league/${id}/details`);
    if (!d) {
      inactive.delete(id);
      if (leagues.delete(id)) w.raw(`DELETE FROM world_leagues WHERE season = ${q(SEASON)} AND id = ${id};`);
      return false;
    }
    state.maxId = Math.max(state.maxId, id);
    const l = leagueFrom(d, leagues.get(id) ?? null, current);
    if (!l) {
      inactive.add(id);
      return true;
    }
    inactive.delete(id);
    leagues.set(id, l);
    w.put("leagues", id, l);
    return true;
  };

  // 1. The first full scan, in chunks the write budget allows (about 2 ids per active league).
  if (state.scanCursor !== null) {
    let gap = 0;
    while (state.scanCursor !== null && timeLeft() > 0 && w.budget() > 500) {
      const from = state.scanCursor;
      const ids = Array.from({ length: Math.min(4000, w.budget() * 2, SCAN_LIMIT - from + 1) }, (_, i) => from + i);
      await each(ids, async (id) => void (await visit(id)), `scan ${from}-${from + ids.length - 1}`);
      // Stop once a whole stretch past the newest league comes back empty.
      gap = state.maxId < from ? gap + ids.length : Math.max(0, from + ids.length - 1 - state.maxId);
      state.scanCursor = gap >= END_GAP || from + ids.length > SCAN_LIMIT ? null : from + ids.length;
      w.flush();
      if (state.scanCursor === null) log(`scan finished: newest league ${state.maxId}`);
    }
  }

  if (state.scanCursor === null) {
    // 2. New leagues since the last run.
    const ids = Number.isFinite(SCAN_LIMIT) ? [] : Array.from({ length: END_GAP }, (_, i) => state.maxId + 1 + i);
    await each(ids, async (id) => void (await visit(id)), "new leagues");

    // 3. After each gameweek: every league again for its results (and inactive ones in case they've drafted).
    if (state.refreshed < lastFinished) {
      const all = [...leagues.keys(), ...inactive];
      if (await each(all, async (id) => void (await visit(id)), `refresh for GW${lastFinished}`)) state.refreshed = lastFinished;
      w.flush();
    }
  }

  // 4. Draft picks, once per league.
  const needPicks = [...leagues.keys()].filter((id) => !picks.has(id));
  await each(
    needPicks.slice(0, Math.max(0, w.budget())),
    async (id) => {
      const c = await get<{ choices: RawChoice[] }>(`draft/${id}/choices`);
      if (!c) return;
      const p = picksFrom(c.choices ?? [], leagues.get(id)!);
      picks.set(id, p);
      w.put("picks", id, p);
    },
    "draft picks",
  );
  w.flush();

  // 5. Trades and pick-ups, once a gameweek.
  // Steps 5 and 6 fetch a lot; skip them on a day the write budget is already spent.
  if (state.trades < lastFinished && w.budget() > 0) {
    const ids = [...leagues.values()].filter((l) => l.t !== "n").map((l) => l.id);
    const ok = await each(
      ids,
      async (id) => {
        const t = await get<{ trades: RawTrade[] }>(`draft/league/${id}/trades`);
        const list = tradesFrom(t?.trades ?? []);
        trades.set(id, list);
        if (list.length) w.put("trades", id, list);
      },
      "trades",
    );
    if (ok && w.budget() > 0) state.trades = lastFinished;
    w.flush();
  }
  if (state.moves < lastFinished && w.budget() > 0) {
    const ok = await each(
      [...leagues.keys()],
      async (id) => {
        const t = await get<{ transactions: RawTransaction[] }>(`draft/league/${id}/transactions`);
        const list = movesFrom(t?.transactions ?? []);
        moves.set(id, list);
        if (list.length) w.put("moves", id, list);
      },
      "pick-ups",
    );
    if (ok && w.budget() > 0) state.moves = lastFinished;
    w.flush();
  }

  // 6. Classic leagues only show this week's points: fill earlier weeks from each manager's history.
  const gaps = [...leagues.values()].filter((l) => l.s !== "h" && missingWeeks(l, lastFinished).length);
  await each(
    gaps.slice(0, Math.max(0, w.budget())),
    async (l) => {
      for (const entry of l.e) {
        const h = await get<{ history: { event: number; points: number }[] }>(`entry/${entry}/history`);
        if (h) addHistory(l, entry, h.history);
      }
      w.put("leagues", l.id, l);
    },
    "classic league histories",
  );
  w.flush();

  // 7. Anything changed but not yet written (a day's write budget ran out), as far as today's budget goes.
  const sync: [Table, Map<number, unknown>][] = [
    ["leagues", leagues],
    ["picks", picks],
    ["trades", trades],
    ["moves", moves],
  ];
  for (const [t, m] of sync) for (const [id, v] of m) if ((t !== "trades" && t !== "moves") || (v as unknown[]).length) w.put(t, id, v);
  w.flush();

  // Keep the working copy now, so a failure below can't lose a run's work.
  state.inactive = [...inactive];
  save("state", state);
  save("leagues", toObj(leagues));
  save("picks", toObj(picks));
  save("trades", toObj(trades));
  save("moves", toObj(moves));
  for (const t of TABLES) save(`hash-${t}`, hashes[t]);

  // 8. The stats the site reads, from everything collected so far.
  const stats = worldStats({ leagues: [...leagues.values()], picks, trades, moves, lastFinished, checkedIds: state.maxId, inactive: inactive.size });
  for (const [key, value] of Object.entries(stats)) {
    const data = JSON.stringify(value);
    // D1 rows top out at 2 MB: skip one that big (with a note) rather than fail the run.
    if (data.length > 1_900_000) log(`stat ${key} is ${data.length} characters, too big for D1; not saved`);
    else for (const s of upsert("world_stats", ["key", q(key)], data)) w.raw(s);
  }
  for (const s of upsert("world_state", ["season", ""], JSON.stringify(state))) w.raw(s);
  w.flush();

  save("state", state);
  log(`done: ${leagues.size} active leagues, ${stats.counts.managers} managers, ${inactive.size} not drafted, ${requests} requests, ${Math.round((Date.now() - started) / 60000)} min`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
