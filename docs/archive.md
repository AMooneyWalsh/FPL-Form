# Season archive (D1)

The owner asked (15 Dec 2026) for "a database of every possible piece of data we can collect". They chose a Cloudflare D1 database over files in GitHub (see the review, item I5).

## How it works

- `worker/archive.ts`, run by the Worker's `scheduled` handler every 10 minutes (`triggers.crons` in `wrangler.jsonc`).
- It does nothing until the D1 binding `DB` exists. `/api/archive` shows `{ "connected": false }` until then, and row counts, snapshot sizes and the last 20 runs after.
- Every run: the small league feeds (`game`, league details, transactions, trades, element-status) and, while a gameweek is on, the Draft `event/{n}/live`. Each response is saved gzipped in `snapshots` only when it differs from the last copy (`latest` holds the hashes), so a quiet week costs almost nothing.
- Then one bigger job, whichever is due first (`nextJob`, unit tested):
  1. `status` hourly: Draft `bootstrap-static`, a `player_status` row whenever a player's injury news or chance of playing changes (FPL keeps no history of this). Within 3 hours of a deadline it also saves the whole file as `players-before-deadline/{n}`, which keeps FPL's own expected points for that week.
  2. `players` daily: the main game's `bootstrap-static` (snapshot, plus one `player_days` row per player with every field: form, expected points, ownership, ICT, xG...).
  3. `fixtures` every 6 hours: main game fixtures (with match stats), draft picks, `bootstrap-dynamic`.
  4. `entries` daily: each manager's `entry/{id}/history` and `public`.
  5. `gameweek` for each finished gameweek not yet archived (final once the next one has started): main game `event/{n}/live` into `gw_player_stats` (stats with xG/xA and the points breakdown), the Draft live file, and every squad into `gw_picks`.
  6. `history` monthly, 35 players a run: main game `element-summary` (match by match, and past seasons) into `player_history`.
  7. `last-season` once: the old site's `data.json` (2025/26) from GitHub.
- Ownership: `ownership` gets a row whenever a player changes hands or is released (owner null = free agent), so "who was available when" can be rebuilt.
- Each run is logged in `runs` (last 3,000 kept). A failed job stays due and runs again next time.
- Every table has a `season` column from the `SEASON` var. Player ids restart each season, so always filter by season.

## Limits (free plan)

- D1: 500 MB per database, 5 GB and 100k rows written a day across the account. At 500 MB every write fails ("Exceeded maximum DB size").
- That happened on 22 Dec 2026, when this shared `drafty-archive` with the every-league data. On 1 Jan 2027 our 14 tables were copied to `drafty-our-league` (binding `DB`), every row checked against the original. The old copies are still in `drafty-archive` and nothing uses them. Missed for good: daily `player_days`, injury news changes and live snapshots from 22 Dec to 1 Jan. Gameweeks, moves and trades are still on FPL, so the job catches those up.
- It was 48 MB on 1 Jan and grows about 2.5 MB a day, nearly all `player_days`, so roughly 420 MB by the end of the season. `/api/archive` shows `databaseBytes` and `failedLastDay`. If it gets near 500 MB, `player_days` can be thinned: the daily `main-bootstrap` snapshot holds the same numbers compressed.
- 50 outgoing requests per run: the biggest job (history) uses 41 with the core feeds.
- 10 ms CPU per run. Parsing the biggest files (1.8 MB) is near that; one job a run keeps it down. If runs start failing with CPU errors in `/api/archive`, move `players` to a lighter copy or the $5 plan.

## Tested

The full catch-up was run locally with `wrangler dev --test-scheduled` and a local D1 (about 45 runs, so about 8 hours live): all 15 gameweeks, 683 player histories, last season's file, no failures. 19.5 MB of raw responses came to 1.1 MB in `snapshots`.

## Setup (once)

1. Cloudflare dashboard, Storage & Databases, D1 SQL Database, Create. Ours is `drafty-our-league`.
2. Add it to `d1_databases` in `wrangler.jsonc` with binding `DB`. The tables are made by the first run.

## Each August

Change `SEASON` with `LEAGUE_ID`, and make a new database for the new season (a second one won't fit in 500 MB). Keep the old one bound under another name so old seasons can still be read.

## Still to build

- A season picker on the site that reads old seasons from here (needed by next August).
- Pages that use the new history: injury news timelines, "free agent when", expected points before each deadline, live match replays.
