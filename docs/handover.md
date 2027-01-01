# Handover (1 Oct 2026)

Read `CLAUDE.md` first, then this. The owner is not technical: explain in plain English, never ask them to run commands, keep the tone human (no em dashes, no stock AI phrasing). Claude may merge its own PRs once the GitHub `check` job passes, then confirm on the live site.

## Where things stand

- **Tests (2 Jan 2027):** `docs/test-cases.md` lists everything the site must do. It writes itself from the tests in `tests/` (browser), `tests-live/` (the real site, every morning) and `shared/`, `worker/` (sums and server). Write the case before the fix. All 30 bugs from `docs/qa-2027-01-01.md` are fixed. Design findings: `docs/ux-test.md`.
- Live site: https://draftyinhere.com (Cloudflare Workers Builds deploys `main`). Domain bought 9 Oct 2026 in the same Cloudflare account, auto-renews; attached via `routes` in `wrangler.jsonc`; www redirects to the bare name. The old workers.dev address still works.
- All six steps of the original plan are built. Page map: `docs/architecture.md` > "Frontend pages". Worker routes: same doc > "Worker routes and caching".

### Layout (PRs #13-#14, `docs/navigation-review.md`)

- Four tabs: Live, League, Moves, Draft. Each has a sticky chip menu (`SubNav` in `app/src/bits.tsx`) with its own link, e.g. `#/draft/redraft`.
- With no link, the site opens on Live while a gameweek is in progress, else League. Old links (`#/trades`, `#/waivers`, `#/players`, `#/table`) redirect.
- `PlayerName` links to `#/player/{id}` (`PlayerPage` in `PlayersPage.tsx`). `Manager` and league-table teams link to `#/manager/{id}` (`ManagerPage.tsx`). Both render `<a>`, so never put them inside a button.
- The "Show" filter uses `useShownManager` in `bits.tsx` (sessionStorage), so it carries across pages. The manager page's "See all trades" sets it.
- Back link steps back within the site only (it counts hashchanges), otherwise goes home.

### Manager page (PRs #15-#17)

- "Season in numbers" has four groups:
  - luck (lucky wins, unlucky losses)
  - scores (highest, lowest, average, bench points), biggest win and defeat, streaks
  - players used and owned, top scorers, points by source
  - transfers (trades, trade net, waivers won, pickup points)
- `allSummaries` builds every manager's summary once so each stat can be ranked.
- `rankOf` takes which way is good (`high` / `low` / `neutral`) and counts from the nearer end ("3rd best", "2nd worst", or custom words like most/fewest, luckiest/unluckiest). The top third is green, the bottom third red, and middle or neutral stats grey. The owner asked for this; keep it.
- Highest and lowest scores are labelled Highest/Lowest, so a lowest score reads "7th best" (a higher low is better).

### Waiver suggestions and API data (PRs #18-#19, `shared/waivers.ts`)

- `/api/players` now keeps form, injury status and news, chance of playing, points per game, minutes, starts, xG, xA and penalty order, plus the next ~3 GWs of fixtures. It's ~20% of raw bootstrap.
- `/api/ownership` is loaded as `data.owners` (who owns each player now; null = free agent).
- `/api/fdr` serves FPL's official fixture difficulty from the main game's API (`fantasy.premierleague.com/api/fixtures/?future=1`, same club ids). The Draft API has no difficulty ratings and its `ep_next` is always null.
  - I first shipped a home-made estimate and the owner rightly called it wrong. Always check the main FPL API before inventing a number.
  - `clubDifficulty` is now only a fallback, and the page says so when it's used.
- Suggestions rating: (0.6 × form + 0.4 × points per game) × fixture factor (±10% per difficulty step from 3, averaged over the next 3) × chance of playing.
  - Out / suspended / unavailable players and anyone with 0 minutes are excluded.
  - `weakestAt` picks the drop: anyone out first, then lowest form.
- `InjuryFlag` (bits.tsx) shows Out / Ban / 75% next to every player name, with the news as a tooltip.
- Waivers page: "Free agent signings" (`freeAgentSignings`), newest first, with points since, following the Show filter.
- Draft > Draft day (`draftDay`): average and slowest pick time (gap since the previous pick; pick 1 isn't timed) and auto picks (`was_auto`). This league had a 30-second pick timer; Ben had 8 auto picks.

### Trade network (Moves > Trades, PR #21)

- `TradeNetwork.tsx`: managers on a circle, dot size = trades made, colour = trade net (green up, red down, grey level, faint = none), line thickness = trades between that pair (from `LedgerRow.partners`). Tap a dot to focus it and list their partners; otherwise shows the top five partnerships. The owner had this on an earlier draft site and asked for it back.

### Season odds (League > Odds, `docs/odds.md`)

- Simulates the rest of the season; shows chances for each prize and forfeit (places 1-3 and 11-14, lowest total, two lowest single gameweeks) and who is immune (top of main-game league 2757). The manager page shows their own odds.
- Season tracker (Dec 2026, `SeasonTracker.tsx`): league points against per-manager Prizes / Prize race / Mid table / Danger / Forfeit zone bands from 6,000 replays of the season using the odds model, with a gameweek stepper showing the odds as they stood that week. See `docs/odds.md`.
- Prizes and forfeits are listed in `PRIZES` in `app/src/OddsPage.tsx`. Update them each season.
- Feature ideas live in `docs/backlog.md`.
- Draft > Redraft "Best then" column (John's idea): see `docs/draft-analysis.md`.

### Gameweek awards graphic

- The owner shares a fun "awards" image in the league chat (first one: after GW5). See `scripts/awards/README.md` for how to remake it each week. Keep it a roast-style roundup, not an ad.

### Live tab (PRs #9-#11)

- Lineups are one two-column grid. Shirts load via `/api/shirt/{code}`. `lineupAsPicked` in `shared/live.ts` undoes FPL's post-gameweek rewrite. The subbed-off starter is crossed out, the bench is numbered GK/1/2/3, and notes read "Came on for X" (or "Will come on for X" while projected).
- Auto-sub rules (checked against FPL):
  - a starter is replaced only on 0 minutes, and the bench is tried in order
  - the formation must keep 1 GK, 3 DEF, 2 MID and 1 FWD
  - the sub keeper only replaces the keeper

  The owner pushed hard on this, so be careful here.

### Live refresh and gameweek picker (9 Oct)

- Live scores refresh every 30 s while games are on (server and phones). Lineups are cached for 15 min during play, so a refresh is 1 call to FPL, not 15. A lineup that failed to load is retried next time.
- Every API response's browser `max-age` is the time left on the server copy, so delays don't stack. Pages refresh when you come back to the tab.
- Live tab has a "‹ Gameweek n ›" picker (any past GW, or the next one). It follows FPL's `current_event`, which moves at each deadline, unless someone picks a week.

### Deadline banner (9 Oct)

- The purple header shows the next gameweek's trade, waiver and team deadlines (`DeadlineBanner` in `App.tsx`, logic in `shared/deadlines.ts`), in the viewer's own time zone, with a countdown to the next one. Times come from bootstrap-static `events` via `/api/players` (`deadlines`).

### Live tab additions (9 Oct, later)

- Position dividers in lineups (`group-end`), a Live > Table view with places moved and this week's score, and both squads shown before the deadline (`SquadPreview`, from ownership).
- Team sheets: `/api/teamsheets/{n}` reads the Premier League's own feed, since FPL only shows lineups after kick-off. Every player at a club whose sheet is out gets a Starting / Bench / Not in squad tag until his match kicks off. First real run: GW6, Sat 10 Oct (sheets about 75 min before 12:30). Check it worked; the feed is unofficial, so if it changes the tags just don't appear.

### DefCon and search (10 Oct)

- Live > Bonus lists defensive contributions per match: who has earned the 2 points and who is within 3 (`defconTable` in `shared/live.ts`). Thresholds come from FPL's `settings.scoring` (DEF 10, MID/FWD 12, GK none). Checked against FPL's own breakdown on GW6.
- Header search (`app/src/Search.tsx`): a magnifier opens a full-screen sheet (rendered into `document.body` so it covers the sticky tabs) that finds managers and any player and links to their pages. `foldText` in `bits.tsx` handles Ø/æ/ß/ł as well as accents, so "odegaard" finds Ødegaard (the Moves > Players search had the same gap).

### Position chart and form range (21 Dec)

- League > Table > "Position each week" (`PositionHistory.tsx`): follow any one manager from the dropdown or by tapping a name on the chart, with their highest, lowest, biggest climb and drop (`positionSummary` in `shared/results.ts`). Tap or step to a gameweek for that week's place and result. The viewer stays on as a thin blue line.
- League > Form: From and To gameweek dropdowns under the "Last 5" shortcuts. A picked run goes in the link (`#/league/form?from=4&to=8`).

### Every league (15 Dec, `docs/world.md`)

- A nightly GitHub Action collects every public Draft league (about 84,000 active) into D1 `world_*` tables, and works out stats the site reads at `/api/world/{key}`. Pages to use it are still to build.

### Lineups, win chance and the season archive (15 Dec)

- Stats > Lineups (`shared/lineups.ts`, `LineupsView.tsx`): each week's score against the best legal XI from the same 15, season table, last week, and the season's bench blunders. The manager page's "Bench pts" tile is now "Left on bench".
- Live > Matches: a win chance bar on each match not yet decided (`shared/winchance.ts`): points so far plus what players still to play usually score (0.6 x points per game + 0.4 x form), normal approximation.
  - 20 Dec: each player's usual score is now blended half and half with FPL's own `ep_this` from the main game (`/api/forecast`, matched by player `code` because main-game and Draft ids differ for ~70 players). Players in the same real match are correlated (same-club defenders 0.6, other teammates 0.2, defender v opposing attacker -0.22, other opponents -0.07), and the per-player spread is 1 + 0.55 x mean. All measured on GW1-15; the numbers are in `LINK` with a comment.
- Season archive: `worker/archive.ts` saves everything from FPL into D1 every 10 minutes. Connected 15 Dec; in its own database, `drafty-our-league`, since 1 Jan (the shared one filled up on 22 Dec). Claude can now use the Cloudflare API directly (see `docs/setup.md`), so don't ask the owner to click through the dashboard for D1, Workers or logs. See `docs/archive.md`.

### Predicted scores and winners (31 Dec)

- Live > Matches, any gameweek that hasn't kicked off: each card shows a predicted score, the predicted winner, the win chance, last five results and average. The "Next up" list shows the scores too. Owner's idea.
- `shared/predict.ts`: best legal XI from each current squad on expected points (the real XI once the deadline passes). Same formula as the live win chance, plus FPL's chance of playing before the deadline. `/api/forecast` now also carries `next` (FPL's `ep_next`).
- FPL's `ep_next` is just form x chance of playing (checked 31 Dec), so it knows nothing about opponents.
- 1 Jan, owner's push: expected points now also allow for minutes (share of the club's last five finished gameweeks; nobody loses more than half) and FPL's fixture difficulty (10% a step from 3). Both come from `/api/outlook/{n}` (this gameweek or the next). `/api/fdr` can't be used: FPL drops a gameweek from it at the deadline. The live win chance uses the same numbers.
- Backtest on GW6-18, using only earlier results: 2,615 player scores (owned players) and all 1,151 possible manager pairings a week. Player error fell in 12 of 13 gameweeks, the average miss on a manager's score went from 9.8 to 8.8, and average predicted totals from 42.9 to 39.3 (real 38.8). Winners called stayed level (59.8% to 59.9%).
- **Don't judge a formula on our 89 real fixtures alone.** I first did, and wrongly told the owner fixture difficulty made it worse. Player error and all pairings are the fair tests. Caveats: FPL only gives today's difficulty ratings, and past injury flags weren't available.
- Chances were overconfident (sides given 92% won 70% of the time), for the live bar too. `TRUST` in `shared/winchance.ts` now pulls each player towards a typical 3.5 points, only for the percentages. 0.55 came out between 0.45 and 0.65 whichever week was left out of the test.
- Opening a predicted match (`PredictedTeams.tsx`) shows each player's expected points three ways: Positions (default), Line-ups and Pitch. Owner liked all three mock-ups and wanted the page itself kept simple, so the closed card hasn't changed and the switch only shows once a match is open. The choice is remembered on the phone (`prediction-view`). Tapping a player explains his number (`explainPoints`), in steps rounded so they always add up. Once games start the card goes back to live lineups.
- Live and past matches (from GW4) use the same three views with real points first and expected (xP) beside them. The expected ones come from numbers frozen at the deadline: `docs/predictions.md`. Going to a player's page from Live and back returns to the same card (`Place` in `LivePage.tsx`, kept in `history.state`).
- Injured and suspended players count as 0, before and after the deadline and in the live bar. We don't predict the auto-sub who'd replace them.
- The average on the cards covers the same last five matches as the chips.
- Only the next gameweek can be opened, because FPL has no forecast beyond it.

### Bugs and UX fixes from the December review (15 Dec, `docs/review-2026-12.md`)

- Every "pts" goes through `pts()` in `shared/words.ts`, so it's "1 pt" not "1 pts".
- App icons, home screen manifest and link previews: `app/public/` holds `favicon.svg`, the PNG icons, `manifest.webmanifest` and `og.png` (the WhatsApp/iMessage preview picture). Tags are in `app/index.html`.
- `ScrollTable` shows "Swipe the table for more columns →" until the table has been scrolled.
- `OnThisPage` (bits.tsx): jump chips built from a page's section headings, on Scoring, Odds, Trades and the manager page.
- Trades > Every trade shows the newest 10, with "Show all N trades". Opening a trade from a link still works (it opens the full list when needed).
- The page-wide share is now a "Share page" row with a hint, so it no longer looks like a doubled button.
- ☰ menu has a "What's new" list at the top: `WHATS_NEW` in `SiteMenu.tsx`. **Add a dated line there whenever a feature ships.**
- Shorter chip labels ("Checker", "Partners", "H2H"); the deadline bar also shows the next other deadline on wide enough screens.

### Share pictures redesigned, condensed pitch (1 Jan)

- All share pictures have one look now, and match pictures say different things before, during and after a gameweek (`shared/matchstory.ts`). "Share all" on Live > Matches draws the whole round. Rules in `docs/share-cards.md`; the owner has high standards here, so look at the actual pictures after any change.
- Owner's QA round, same night: the live win chance now uses the deadline's numbers (bar anyone ruled out since). FPL's form drops games over 30 days old every day, so a team's projection fell 5 points before anyone had kicked off. A match still going on no longer counts in the W-D-L next to it. The away side's bars are blue, as two purples were too close.
- The on-page pitch is shorter and shows who's playing, played, to play or didn't play.

### Share: phone size or full data (14 Dec)

- Every Share button with more to show offers "Phone size" (the old picture) or "Full data" (everything, often a wide picture). See `docs/share-cards.md`.

### Stats tab and side menu (14 Dec)

- League had grown to ten sections, so Luck, Records, Scoring and Injuries moved to a new Stats tab (owner's pick). Old `#/league/luck` style links redirect in `App.tsx`.
- ☰ menu in the header (`SiteMenu.tsx`): every page with a one-line hint, current page marked. Closes on Escape, backdrop tap, picking a page, or any page change.
- Live > Bonus: each match card has "Show all N players' BPS" to see everyone in that fixture, not just the bonus places.

### Stats > Scoring (14 Dec)

- Points by action for every manager: goals, assists, clean sheets, saves, penalty saves, defensive contributions, minutes, bonus, plus "Points thrown away" (goals conceded, cards, own goals, missed pens). Owner's idea, from screenshots of another site.
- `/api/points/{n}` (worker `servePoints`) trims FPL's `event/{n}/live` `explain` to points per action per player; finished weeks are kept for good. `shared/scoring.ts` adds them up for the XI that counted (after auto-subs), so totals equal real scores. `scripts/regression.ts` checks that for every gameweek.
- Also points by position (GK/DEF/MID/FWD of the XI that counted, from `Gameweek.points`, positions from `/api/players`).
- Stats > Luck has a second layer, "Expected points": the table replayed on expected scores built from FPL's xG, xA and xGC (`docs/expected-points.md`). FPL has no past expected points of its own.
- Stats > Injuries: flagged players now, and games regulars missed all season (`docs/injuries.md`).
- "Share page" (`PageShare`) on Scoring, Records, Odds, Trades, Luck and Injuries: one wide picture of the whole page. See `docs/share-cards.md`.

### Your week strip (8 Nov)

- Live > Matches shows your score, how far you are from the league median, and your place this week ("7th of 14"), above the match cards once games start. `weekStanding` in `shared/live.ts`. Owner's idea.

## Backlog batch (21-22 Oct 2026, `docs/build-plan-2026-10.md`)

Owner picked backlog items 1, 2, 3, 5, 6, 7, 8, 10. All built:

- **Moves > Trade checker / Trade partners** (`shared/trading.ts`, `docs/trade-tools.md`). Rating = the waiver suggestion formula (`playerRating` in `shared/waivers.ts`) with pre-season draft rank mixed in, worth 4 starts and fading (`tradeBase`, owner's idea); best XI tries every legal formation. Trades must be like for like. Checker links carry the trade (`#/moves/checker?from=&with=&give=&get=`).
- **League > Power** (`shared/power.ts`, `docs/power-and-rivalries.md`): z-scores of last-4 average 35%, season average 25%, all-play 20%, current squad's best XI over last 4 GWs 20%.
- **Waiver order**: FPL's `waiver_pick` (confirmed = reverse H2H table after the last finished GW). Top of Moves > Waivers, and on manager pages.
- **Rivalry pages**: League > Head to head (`shared/rivalry.ts`, `app/src/RivalryView.tsx`), pair in the link `#/league/h2h?a=&b=`.
- **Trade week by week**: `tradeTimeline` in `shared/moves.ts` replays verdicts with the season cut at each GW; last point always equals the card. Plus "Biggest turnarounds" on Trades.
- **League > Recap** (`shared/recap.ts`, `docs/recap.md`): facts and words for any finished GW, `#/league/recap?gw=`. Wording varies by GW number, never on refresh.
- **Share cards** (`shared/share.ts` content, `app/src/share.ts` canvas drawing, `ShareButton`, `docs/share-cards.md`): Live matches and table, trade cards, manager pages, recap, season tracker, and the header of nearly every table or leaderboard section (helpers in `app/src/shareCards.ts`, new `table` block). Pictures follow the viewer's light or dark mode. Preview first, then the phone share sheet or Save image. Not yet tried on a real phone.
- Links can carry settings after `?`: `hashParams()` / `replaceHashParams()` in `bits.tsx`.
- Tidy-ups left: `rankOf`/`ordinal` duplicated in `ManagerPage.tsx` and `TradePartnersPage.tsx`; Live has its own gameweek picker (could use `GameweekPicker` from bits).

## UX review (10 Oct)

- Findings and the agreed plan: `docs/ux-review-2026-10-10.md`. The two live-gameweek wording bugs are fixed.
- Design system built: rules in `docs/design-system.md`, live at `#/styleguide`. Tokens at the top of `styles.css`; `Tag`, `StatTile`, `SectionHead`, `Explainer` in `bits.tsx`. "You" is purple now (was green).
- Usability batch done (see "Done" in the review doc): Live Fixtures/Bonus by day with folding, slim header, menu fades, fold-away explanations, folded trade cards and waiver gameweeks, plain labels, form on the phone table.
- Still open from the review: a proper player page, a "My team" view, desktop layout.

## Checks before merging

- `npm run check` (typecheck, 112 tests, build).
- `npx tsx scripts/regression.ts` after touching `shared/` (checks against live FPL data).
- UI: headless Chromium (`/opt/pw-browsers/chromium`, `playwright-core` in the scratchpad) at 390px. Use a small local Node server (under 30 lines) that:
  - serves `dist/`
  - proxies `/api/*` to the live Worker
  - answers any route you've changed (e.g. `/api/players`, `/api/fdr`) by calling the new `trimPlayers` / `trimFixtures` from `worker/index.ts` via `tsx`

  Set `localStorage.myTeamEntryId = "1412"` to view as the owner.
- The sandbox's browser proxy sometimes fails requests to the live site (`ERR_TOO_MANY_RETRIES`). Confirm live deploys with `curl` against the JS bundle and `/api/*` instead.
- Screenshots: use a new file name each time. Re-reading the same path can show a stale image.

## Open with the owner

1. Old site (root `index.html` + `data.json`): archive it into an `old-site/` folder or replace it with a redirect? No answer yet.
2. Optional max-3-per-club switch on the hindsight redraft (not an official Draft rule)?
3. Waiver suggestions are new. Ask whether the ratings and drop picks look sensible against the owner's own judgement.
4. Gameweek 6 (from Sat 10 Oct) is the Live tab's first real in-play run, especially the "Will come on for X" projections. Ask the owner for screenshots.
5. Awards graphic: offer a fresh one after each gameweek (`scripts/awards/`).
6. Ideas raised but not built: season xG over/under-performance from per-gameweek live stats.
7. Ask the owner to try a Share button on their phone (only tested in a headless browser).

## Known limits

- Full site test on 1 Jan 2027: `docs/qa-2027-01-01.md` (30 open bugs, B01 to B30, with where and how to fix) and every case in `docs/qa-2027-01-01-cases.md`. Mark bugs off there as they are fixed.

- KV storage isn't set up (harmless). Cloudflare doesn't build PR branches (checked 15 Dec: only PRs #2-#4 on 30 Sept got a Workers Builds check, all instant failures; none since, and every `main` build passes). Turning previews back on would need the Builds permission on Claude's token to read why. Not worth it while the owner doesn't review before merging.
- The project note lives in the vault repo (`amooneywalsh/second-brain`, `01-Projects/Draft FPL/Draft FPL.md`). Cloud sessions update it directly and push to the vault's `main`; see `CLAUDE.md` for the steps. `docs/vault-note-draft.md` is only a fallback for when the vault can't be reached.
