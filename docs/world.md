# Every league (the "world" collector)

The owner wants to compare our league and managers with every other FPL Draft league, with full numbers, not a sample (15 Dec 2026). They chose GitHub Actions to do the collecting (free, as the repo is public) over the $5 Cloudflare plan, after hearing that GitHub's timer can run late or skip (harmless for weekly numbers, rules out anything live).

## Scale (measured 15 Dec)

League ids run to about 175,000. In a random 400: 44% don't exist, 8% never drafted, 48% active. So roughly 84,000 active leagues and 500,000 managers (58% head to head).

## How it works

- `.github/workflows/world.yml` runs `scripts/world/crawl.mts` nightly at 02:41 UTC (and on demand from the Actions tab). It skips quietly until the `CLOUDFLARE_API_TOKEN` repository secret exists.
- The crawler keeps a working copy in `.world/` (gzipped JSON, kept between runs with the Actions cache) and writes every change to D1 (`drafty-archive`, tables `world_*`), which is the permanent copy. If the cache is lost it reloads from D1.
- At most 12 requests a second to FPL, 8 at a time, backing off on errors or 429.
- Within each run, in order, as far as a 5h20m time budget and a 60,000-row D1 write budget allow (the free plan allows 100,000 a day, shared with the site's own archive):
  1. The first full scan of league ids, in chunks, until 2,000 ids in a row come back missing.
  2. New leagues past the highest id.
  3. After each gameweek, every league again (and the not-drafted ones, in case they've since drafted).
  4. Draft picks for leagues that don't have them.
  5. Trades and waiver/free agent moves once a gameweek.
  6. Classic leagues only show the current week's points, so earlier weeks come from each manager's `entry/{id}/history`.
  7. Anything changed but not yet written (when a day's budget ran out).
  8. The stats (`worldStats` in `shared/world.ts`) into `world_stats`.
- The day's write count is kept in D1 (`world_writes`), written in the same batch as the rows, and the collector also reads Cloudflare's own count for the whole database when its token allows. It stops at 60,000 of its own rows or 92,000 in all, whichever comes first. (16 Dec 2026 the count lived only in the working copy: a run that crossed midnight and then crashed lost it, and the next run wrote another 60,000, taking the day to 122,000.)
- Values over D1's 100 KB statement limit are written in 40,000-character pieces (`upsert`). A stat over 2 MB is skipped with a note in the log.
- The working copy is saved before the stats are worked out, so a failure there can't lose a run's work.
- Rows are only written when they change (hashes kept in `.world/`). Expect the first complete picture after about a week of nightly runs, limited by D1's daily writes rather than FPL.
- Only ids and numbers are kept, never team or manager names, and the site must never show another league's names.

## Data

`shared/world.ts` documents the compact shapes. `world_leagues.data` is a `WorldLeague`: entry ids and points per gameweek (`w[event][i]`). `world_picks`, `world_trades` (all states; `p` = went through) and `world_moves` (all claims, with result) hold one row per league.

`/api/world/{key}` serves `world_stats` rows to the site, keys: `counts`, `scores` (histogram of every manager's points per gameweek), `season` (season totals), `adp` (per player: leagues, average pick, average round, median pick), `market` (per player: times traded, 20 most recent trades), `hot` (per gameweek: most picked up and dropped), `profiles` (percentiles of trades per manager, moves per manager, average score, table spread), `records` (top weekly scores, biggest wins, top season totals), `event`, `updated`.

## Testing locally

`NODE_USE_ENV_PROXY=1 WORLD_D1=local WORLD_D1_PERSIST=/tmp/wd1 WORLD_DIR=/tmp/world WORLD_SCAN_LIMIT=150 npx tsx scripts/world/crawl.mts` scans the first 150 ids into a local D1 (tested 15 Dec: 114 active leagues, 983 managers, 942 requests, 2 minutes; a second run wrote only the stats; deleting the working copy reloaded it from D1).

## Watch out for

- GitHub turns scheduled workflows off after 60 days without commits to the repo (likely over the summer). Fix: run it from the Actions tab, or add a Cloudflare cron that triggers it.
- Each August: change `SEASON` in `wrangler.jsonc` (the crawler reads it from there) and the state starts afresh.
- D1 size: roughly 1 GB a season for this. The free plan has 500 MB per database (5 GB per account), and `drafty-archive` hit that on 22 Dec 2026: writes failed for at least our own archive. Checked again on 1 Jan: the nightly run **is** saving (leagues, moves and trades dated 29 and 31 Dec and 1 Jan, 51,539 rows that day), but the database is at 534 MB, so it could start refusing at any time. Our own archive moved out on 1 Jan 2027 (`docs/archive.md`). Its old copies take up under 50 MB, so clearing them wouldn't fix this for long: `world_moves` alone is 155 MB. Needs a decision from the owner.

## Still to build (the pages)

Owner liked all six ideas: your score vs every Draft manager, draft value vs the world (ADP), the trade market, our league's profile, world records, hot players.
