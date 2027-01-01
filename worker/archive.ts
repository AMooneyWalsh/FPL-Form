// The season archive: a timed job (every 10 minutes) that saves everything we
// can get from FPL into a Cloudflare D1 database, so nothing is lost when FPL
// overwrites it (injury news, who was a free agent when, FPL's own predicted
// points) or stops serving it at the end of the season. See docs/archive.md.
//
// Each run fetches the small league feeds, keeps a copy of anything that
// changed, then does one bigger job from a list (whichever is due). One job a
// run keeps each run small: the free plan allows little CPU time and 50
// requests per run. If a run fails, the job is still due and runs next time.

const DRAFT = "https://draft.premierleague.com/api/";
const MAIN = "https://fantasy.premierleague.com/api/";
const LAST_SEASON_URL = "https://raw.githubusercontent.com/amooneywalsh/fpl-form/main/data.json";
const USER_AGENT = "DraftyInHere/1.0 (+https://github.com/amooneywalsh/fpl-form)";
const SCHEMA_VERSION = "1";
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Players fetched per run for the per-player history crawl. */
const SUMMARIES_PER_RUN = 35;
/** Runs log rows kept. */
const RUNS_KEPT = 3000;

export interface ArchiveEnv {
  DB?: D1Database;
  LEAGUE_ID: string;
  /** e.g. "2026-27". Changes every season, with LEAGUE_ID. */
  SEASON?: string;
}

const SCHEMA = [
  // Raw copies of whole FPL responses, gzipped, saved only when they change.
  `CREATE TABLE IF NOT EXISTS snapshots (season TEXT NOT NULL, source TEXT NOT NULL, fetched_at TEXT NOT NULL, hash TEXT NOT NULL, bytes INTEGER NOT NULL, body BLOB NOT NULL, PRIMARY KEY (season, source, fetched_at))`,
  `CREATE TABLE IF NOT EXISTS latest (season TEXT NOT NULL, source TEXT NOT NULL, hash TEXT NOT NULL, fetched_at TEXT NOT NULL, PRIMARY KEY (season, source))`,
  // Injury and suspension news, a row each time it changes for a player.
  `CREATE TABLE IF NOT EXISTS player_status (season TEXT NOT NULL, element INTEGER NOT NULL, seen_at TEXT NOT NULL, status TEXT, news TEXT, chance_this INTEGER, chance_next INTEGER, news_added TEXT, PRIMARY KEY (season, element, seen_at))`,
  // Every player's full numbers once a day (form, expected points, ownership, xG...).
  `CREATE TABLE IF NOT EXISTS player_days (season TEXT NOT NULL, day TEXT NOT NULL, element INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (season, day, element))`,
  // Who owned each player in our league, a row each time it changes (owner null = free agent).
  `CREATE TABLE IF NOT EXISTS ownership (season TEXT NOT NULL, element INTEGER NOT NULL, seen_at TEXT NOT NULL, owner INTEGER, PRIMARY KEY (season, element, seen_at))`,
  `CREATE TABLE IF NOT EXISTS transactions (season TEXT NOT NULL, id INTEGER NOT NULL, event INTEGER, data TEXT NOT NULL, PRIMARY KEY (season, id))`,
  `CREATE TABLE IF NOT EXISTS trades (season TEXT NOT NULL, id INTEGER NOT NULL, event INTEGER, state TEXT, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (season, id))`,
  `CREATE TABLE IF NOT EXISTS fixtures (season TEXT NOT NULL, id INTEGER NOT NULL, event INTEGER, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (season, id))`,
  // Each finished gameweek: every player's stats (with xG and the points breakdown) and every squad.
  `CREATE TABLE IF NOT EXISTS gw_player_stats (season TEXT NOT NULL, event INTEGER NOT NULL, element INTEGER NOT NULL, stats TEXT NOT NULL, explain TEXT, PRIMARY KEY (season, event, element))`,
  `CREATE TABLE IF NOT EXISTS gw_picks (season TEXT NOT NULL, event INTEGER NOT NULL, entry INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (season, event, entry))`,
  `CREATE TABLE IF NOT EXISTS gameweeks (season TEXT NOT NULL, event INTEGER NOT NULL, archived_at TEXT NOT NULL, PRIMARY KEY (season, event))`,
  // Each player's match-by-match history and past seasons, from the main game.
  `CREATE TABLE IF NOT EXISTS player_history (season TEXT NOT NULL, element INTEGER NOT NULL, data TEXT NOT NULL, fetched_at TEXT NOT NULL, PRIMARY KEY (season, element))`,
  `CREATE TABLE IF NOT EXISTS runs (at TEXT NOT NULL, job TEXT NOT NULL, ok INTEGER NOT NULL, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
];

// ---------------------------------------------------------------- planning

export interface GameInfo {
  current_event: number;
  current_event_finished: boolean;
  next_event: number | null;
}

export type JobName = "status" | "players" | "fixtures" | "entries" | "gameweek" | "history" | "last-season";

/** When each repeating job last finished (ms since 1970), and the crawl cursors. */
export interface JobState {
  done: Partial<Record<JobName, number>>;
  /** Gameweeks already archived. */
  archived: number[];
  /** Next player id for the history crawl, or null when the crawl is finished. */
  historyCursor: number | null;
}

/**
 * The one bigger job for this run, or null when nothing is due. Order matters:
 * injury news hourly comes first, then the daily copies, then catching up.
 */
export function nextJob(now: number, game: GameInfo, s: JobState): { job: JobName; event?: number } | null {
  const since = (j: JobName) => now - (s.done[j] ?? 0);
  if (since("status") >= HOUR_MS - 5 * 60_000) return { job: "status" };
  if (since("players") >= DAY_MS - 30 * 60_000) return { job: "players" };
  if (since("fixtures") >= DAY_MS / 4) return { job: "fixtures" };
  if (since("entries") >= DAY_MS - 30 * 60_000) return { job: "entries" };
  // A gameweek is final once the next one has started.
  const finished = game.current_event_finished ? game.current_event : game.current_event - 1;
  for (let n = 1; n <= finished; n++) {
    if (!s.archived.includes(n)) return { job: "gameweek", event: n };
  }
  // Per-player histories: a full crawl about once a month.
  if (s.historyCursor !== null || since("history") >= 30 * DAY_MS) return { job: "history" };
  if (!s.done["last-season"]) return { job: "last-season" };
  return null;
}

/** What changed in our league's ownership: [element, owner] pairs to record. */
export function ownershipChanges(before: Map<number, number | null>, now: { element: number; owner: number | null }[]): [number, number | null][] {
  const out: [number, number | null][] = [];
  for (const e of now) {
    const was = before.get(e.element);
    if (was === undefined ? e.owner !== null : was !== e.owner) out.push([e.element, e.owner]);
  }
  return out;
}

export interface StatusFields {
  status: string;
  news: string;
  chance_of_playing_this_round: number | null;
  chance_of_playing_next_round: number | null;
  news_added: string | null;
}

export const statusKey = (p: StatusFields) =>
  [p.status, p.news, p.chance_of_playing_this_round ?? "", p.chance_of_playing_next_round ?? ""].join("|");

// ---------------------------------------------------------------- running

class Archive {
  private notes: string[] = [];
  constructor(
    private db: D1Database,
    private season: string,
    private now: Date,
  ) {}

  private iso() {
    return this.now.toISOString();
  }

  note(s: string) {
    this.notes.push(s);
  }

  summary() {
    return this.notes.join("; ");
  }

  async ensureSchema() {
    const row = await this.db
      .prepare("SELECT value FROM meta WHERE key = 'schema'")
      .first<{ value: string }>()
      .catch(() => null);
    if (row?.value === SCHEMA_VERSION) return;
    await this.db.batch([...SCHEMA.map((s) => this.db.prepare(s)), this.db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema', ?)").bind(SCHEMA_VERSION)]);
  }

  async getMeta<T>(key: string, fallback: T): Promise<T> {
    const row = await this.db.prepare("SELECT value FROM meta WHERE key = ?").bind(`${this.season}:${key}`).first<{ value: string }>();
    return row ? (JSON.parse(row.value) as T) : fallback;
  }

  async setMeta(key: string, value: unknown) {
    await this.db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)").bind(`${this.season}:${key}`, JSON.stringify(value)).run();
  }

  /** Saves a raw response if it differs from the last copy of the same source. True when saved. */
  async snapshot(source: string, body: string): Promise<boolean> {
    const hash = await sha1(body);
    const last = await this.db.prepare("SELECT hash FROM latest WHERE season = ? AND source = ?").bind(this.season, source).first<{ hash: string }>();
    if (last?.hash === hash) return false;
    const gz = await gzip(body);
    await this.db.batch([
      this.db
        .prepare("INSERT OR REPLACE INTO snapshots (season, source, fetched_at, hash, bytes, body) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(this.season, source, this.iso(), hash, body.length, gz),
      this.db.prepare("INSERT OR REPLACE INTO latest (season, source, hash, fetched_at) VALUES (?, ?, ?, ?)").bind(this.season, source, hash, this.iso()),
    ]);
    this.note(`saved ${source}`);
    return true;
  }

  async run(statements: D1PreparedStatement[]) {
    // D1 takes big batches, but smaller ones keep any single failure contained.
    for (let i = 0; i < statements.length; i += 80) await this.db.batch(statements.slice(i, i + 80));
  }

  stmt(sql: string, ...values: unknown[]) {
    return this.db.prepare(sql).bind(...values);
  }

  get seasonName() {
    return this.season;
  }

  get time() {
    return this.iso();
  }
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const body = await res.text();
  // FPL sometimes answers with an HTML maintenance page. Only keep JSON.
  const first = body.trimStart()[0];
  if (first !== "{" && first !== "[") throw new Error(`Not JSON from ${url}`);
  return body;
}

async function sha1(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function gzip(text: string): Promise<ArrayBuffer> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** The timed run. Does nothing until the D1 database is connected. */
export async function runArchive(env: ArchiveEnv, when = new Date()): Promise<string> {
  if (!env.DB) return "no database connected";
  const season = env.SEASON ?? "unknown";
  const a = new Archive(env.DB, season, when);
  await a.ensureSchema();
  let job: JobName | "core" = "core";
  let ok = true;
  try {
    const game = await core(a, env);
    const state: JobState = {
      done: await a.getMeta("done", {}),
      archived: await a.getMeta("archived", []),
      historyCursor: await a.getMeta<number | null>("historyCursor", null),
    };
    const next = nextJob(when.getTime(), game, state);
    if (next) {
      job = next.job;
      const finished = await JOBS[next.job](a, env, game, state, next.event);
      if (finished) await a.setMeta("done", { ...state.done, [next.job]: when.getTime() });
    }
  } catch (e) {
    ok = false;
    a.note(String(e instanceof Error ? e.message : e));
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO runs (at, job, ok, note) VALUES (?, ?, ?, ?)").bind(when.toISOString(), job, ok ? 1 : 0, a.summary().slice(0, 500)),
    env.DB.prepare(`DELETE FROM runs WHERE rowid <= (SELECT MAX(rowid) FROM runs) - ${RUNS_KEPT}`),
  ]);
  return `${job}: ${ok ? "ok" : "failed"} ${a.summary()}`;
}

/** Every run: the small league feeds, and the live scores while a gameweek is on. */
async function core(a: Archive, env: ArchiveEnv): Promise<GameInfo> {
  const L = env.LEAGUE_ID;
  const [gameText, details, transactions, trades, status] = await Promise.all([
    fetchText(`${DRAFT}game`),
    fetchText(`${DRAFT}league/${L}/details`),
    fetchText(`${DRAFT}draft/league/${L}/transactions`),
    fetchText(`${DRAFT}draft/league/${L}/trades`),
    fetchText(`${DRAFT}league/${L}/element-status`),
  ]);
  const game = JSON.parse(gameText) as GameInfo;
  await a.snapshot("game", gameText);
  await a.snapshot("league-details", details);

  if (await a.snapshot("transactions", transactions)) {
    const list = (JSON.parse(transactions) as { transactions: { id: number; event: number }[] }).transactions ?? [];
    await a.run(list.map((t) => a.stmt("INSERT OR REPLACE INTO transactions (season, id, event, data) VALUES (?, ?, ?, ?)", a.seasonName, t.id, t.event, JSON.stringify(t))));
  }
  if (await a.snapshot("trades", trades)) {
    const list = (JSON.parse(trades) as { trades: { id: number; event: number; state: string }[] }).trades ?? [];
    await a.run(
      list.map((t) =>
        a.stmt("INSERT OR REPLACE INTO trades (season, id, event, state, data, updated_at) VALUES (?, ?, ?, ?, ?, ?)", a.seasonName, t.id, t.event, t.state, JSON.stringify(t), a.time),
      ),
    );
  }
  if (await a.snapshot("ownership", status)) {
    const now = (JSON.parse(status) as { element_status: { element: number; owner: number | null }[] }).element_status ?? [];
    const before = new Map<number, number | null>(await a.getMeta<[number, number | null][]>("owners", []));
    const changes = ownershipChanges(before, now);
    await a.run(changes.map(([el, owner]) => a.stmt("INSERT OR REPLACE INTO ownership (season, element, seen_at, owner) VALUES (?, ?, ?, ?)", a.seasonName, el, a.time, owner)));
    await a.setMeta(
      "owners",
      now.filter((e) => e.owner !== null).map((e) => [e.element, e.owner]),
    );
    if (changes.length) a.note(`${changes.length} ownership changes`);
  }
  // Live scores while a gameweek is being played, so a match can be replayed later.
  if (!game.current_event_finished && game.current_event > 0) {
    await a.snapshot(`live/${game.current_event}`, await fetchText(`${DRAFT}event/${game.current_event}/live`));
  }
  return game;
}

type Job = (a: Archive, env: ArchiveEnv, game: GameInfo, s: JobState, event?: number) => Promise<boolean>;

interface DraftBootstrap {
  elements: (StatusFields & { id: number })[];
  events: { data: { id: number; deadline_time: string }[] };
}

const JOBS: Record<JobName, Job> = {
  /** Hourly: injury news changes, and a copy of the players just before each deadline (FPL's predicted points). */
  async status(a, _env, game) {
    const text = await fetchText(`${DRAFT}bootstrap-static`);
    const boot = JSON.parse(text) as DraftBootstrap;
    const keys = new Map<number, string>(await a.getMeta<[number, string][]>("statusKeys", []));
    const changed = boot.elements.filter((p) => keys.get(p.id) !== statusKey(p));
    await a.run(
      changed.map((p) =>
        a.stmt(
          "INSERT OR REPLACE INTO player_status (season, element, seen_at, status, news, chance_this, chance_next, news_added) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          a.seasonName,
          p.id,
          a.time,
          p.status,
          p.news,
          p.chance_of_playing_this_round,
          p.chance_of_playing_next_round,
          p.news_added,
        ),
      ),
    );
    await a.setMeta(
      "statusKeys",
      boot.elements.map((p) => [p.id, statusKey(p)]),
    );
    if (changed.length) a.note(`${changed.length} news changes`);
    const next = boot.events.data.find((e) => e.id === game.next_event);
    const toDeadline = next ? Date.parse(next.deadline_time) - Date.parse(a.time) : Infinity;
    if (next && toDeadline > 0 && toDeadline <= 3 * HOUR_MS) await a.snapshot(`players-before-deadline/${next.id}`, text);
    return true;
  },

  /** Daily: every player's full numbers from the main game, and the Draft players file. */
  async players(a) {
    const text = await fetchText(`${MAIN}bootstrap-static/`);
    await a.snapshot("main-bootstrap", text);
    const boot = JSON.parse(text) as { elements: Record<string, unknown>[] };
    const day = a.time.slice(0, 10);
    await a.run(boot.elements.map((p) => a.stmt("INSERT OR REPLACE INTO player_days (season, day, element, data) VALUES (?, ?, ?, ?)", a.seasonName, day, p.id, JSON.stringify(p))));
    await a.snapshot("draft-bootstrap", await fetchText(`${DRAFT}bootstrap-static`));
    return true;
  },

  /** Four times a day: fixtures with their stats, and the draft picks. */
  async fixtures(a, env) {
    const text = await fetchText(`${MAIN}fixtures/`);
    if (await a.snapshot("fixtures", text)) {
      const list = JSON.parse(text) as { id: number; event: number | null }[];
      await a.run(list.map((f) => a.stmt("INSERT OR REPLACE INTO fixtures (season, id, event, data, updated_at) VALUES (?, ?, ?, ?, ?)", a.seasonName, f.id, f.event, JSON.stringify(f), a.time)));
    }
    await a.snapshot("draft-choices", await fetchText(`${DRAFT}draft/${env.LEAGUE_ID}/choices`));
    await a.snapshot("bootstrap-dynamic", await fetchText(`${DRAFT}bootstrap-dynamic`));
    return true;
  },

  /** Daily: each manager's history and public page. */
  async entries(a, env) {
    const details = JSON.parse(await fetchText(`${DRAFT}league/${env.LEAGUE_ID}/details`)) as { league_entries: { entry_id: number | null }[] };
    for (const e of details.league_entries) {
      if (!e.entry_id) continue;
      await a.snapshot(`entry/${e.entry_id}/history`, await fetchText(`${DRAFT}entry/${e.entry_id}/history`));
      await a.snapshot(`entry/${e.entry_id}/public`, await fetchText(`${DRAFT}entry/${e.entry_id}/public`));
    }
    return true;
  },

  /** Once per finished gameweek: every player's stats and every squad. */
  async gameweek(a, env, _game, s, event) {
    if (!event) return true;
    const mainLive = await fetchText(`${MAIN}event/${event}/live/`);
    await a.snapshot(`main-live/${event}`, mainLive);
    const live = JSON.parse(mainLive) as { elements: { id: number; stats: unknown; explain: unknown }[] };
    await a.run(
      live.elements.map((p) =>
        a.stmt("INSERT OR REPLACE INTO gw_player_stats (season, event, element, stats, explain) VALUES (?, ?, ?, ?, ?)", a.seasonName, event, p.id, JSON.stringify(p.stats), JSON.stringify(p.explain)),
      ),
    );
    await a.snapshot(`live/${event}`, await fetchText(`${DRAFT}event/${event}/live`));
    const details = JSON.parse(await fetchText(`${DRAFT}league/${env.LEAGUE_ID}/details`)) as { league_entries: { entry_id: number | null }[] };
    const picks: D1PreparedStatement[] = [];
    for (const e of details.league_entries) {
      if (!e.entry_id) continue;
      const text = await fetchText(`${DRAFT}entry/${e.entry_id}/event/${event}`);
      picks.push(a.stmt("INSERT OR REPLACE INTO gw_picks (season, event, entry, data) VALUES (?, ?, ?, ?)", a.seasonName, event, e.entry_id, text));
    }
    await a.run(picks);
    await a.run([a.stmt("INSERT OR REPLACE INTO gameweeks (season, event, archived_at) VALUES (?, ?, ?)", a.seasonName, event, a.time)]);
    await a.setMeta("archived", [...new Set([...s.archived, event])].sort((x, y) => x - y));
    a.note(`archived GW${event}`);
    return true;
  },

  /** Each player's match-by-match history and past seasons, a batch a run. */
  async history(a, _env, _game, s) {
    const boot = JSON.parse(await fetchText(`${DRAFT}bootstrap-static`)) as DraftBootstrap;
    const ids = boot.elements.map((p) => p.id).sort((x, y) => x - y);
    const from = s.historyCursor ?? ids[0];
    const batch = ids.filter((id) => id >= from).slice(0, SUMMARIES_PER_RUN);
    const rows: D1PreparedStatement[] = [];
    for (const id of batch) {
      const text = await fetchText(`${MAIN}element-summary/${id}/`);
      rows.push(a.stmt("INSERT OR REPLACE INTO player_history (season, element, data, fetched_at) VALUES (?, ?, ?, ?)", a.seasonName, id, text, a.time));
    }
    await a.run(rows);
    const after = ids.find((id) => id > batch[batch.length - 1]);
    await a.setMeta("historyCursor", after ?? null);
    a.note(`player histories ${batch[0]}-${batch[batch.length - 1]}`);
    // Only "done" once the whole crawl has finished.
    return after === undefined;
  },

  /** Once: last season's league file from the old site, so it sits with everything else. */
  async "last-season"(a) {
    const text = await fetchText(LAST_SEASON_URL);
    await a.snapshot("old-site-data-2025-26", text);
    return true;
  },
};

// ---------------------------------------------------------------- reading

/** What's in the archive, for /api/archive: row counts and the latest runs. */
export async function archiveStatus(env: ArchiveEnv): Promise<unknown> {
  if (!env.DB) return { connected: false };
  const db = env.DB;
  const tables = ["snapshots", "player_status", "player_days", "ownership", "transactions", "trades", "fixtures", "gw_player_stats", "gw_picks", "gameweeks", "player_history"];
  try {
    const counts = await db.batch(tables.map((t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`)));
    const size = await db.prepare("SELECT COALESCE(SUM(LENGTH(body)), 0) AS gz, COALESCE(SUM(bytes), 0) AS raw FROM snapshots").first<{ gz: number; raw: number }>();
    const runs = await db.prepare("SELECT at, job, ok, note FROM runs ORDER BY rowid DESC LIMIT 20").all();
    const failed = await db.prepare("SELECT COUNT(*) AS n FROM runs WHERE ok = 0 AND at > ?").bind(new Date(Date.now() - DAY_MS).toISOString()).first<{ n: number }>();
    return {
      connected: true,
      season: env.SEASON ?? "unknown",
      rows: Object.fromEntries(tables.map((t, i) => [t, (counts[i].results[0] as { n: number }).n])),
      snapshotBytes: size,
      /** The free plan stops all writes at 500 MB. */
      databaseBytes: counts[0].meta.size_after,
      failedLastDay: failed?.n ?? 0,
      lastRuns: runs.results,
    };
  } catch (e) {
    return { connected: true, error: String(e instanceof Error ? e.message : e) };
  }
}
