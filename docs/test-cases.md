# Test cases

Everything the site is expected to do, and how each thing is checked. This is the list to hold any change against.

**This file writes itself from the tests** (`npm run cases`), so it can't say one thing while the tests check another. CI fails if the two don't match, or if any case fails, and nothing goes live until both pass.

## Keeping it up to date

- **Found a bug?** Write the case first, see it fail, then fix it. The case stays for good.
- **New feature?** Add its cases in the same pull request: what should happen, what happens when it's empty, when FPL is down, on a 320px phone and in dark mode. Most of that comes free, because the "every page" cases pick up any page added to `PAGES` in `tests/harness.ts`.
- **Changed what something should do?** Change the case's wording too. The difference to this file in the pull request is the record of what changed.
- **Never** skip or loosen a case to get a change through. If a case is wrong, say why in the pull request.
- **Changed how something looks on purpose?** `npm run looks` saves new pictures. Look at each one before committing it.

To run it: `npm run check` (the sums, the server, and that this list is current) and `npm run browser` (everything in a real browser). The browser tests use the league exactly as it was on 1 January 2027, plus made-up moments built from it in `tests/scenes.ts`, so they give the same answer every time. `npx tsx scripts/regression.ts` checks the sums against today's FPL data.

The full test that started this is in `qa-2027-01-01.md`. The standards behind the design cases are in `ux-test.md`.

## How much is covered

| | Cases | Checks run |
|---|---|---|
| In a real browser, before every change goes live | 140 | 308 |
| On the real site, every morning | 5 | 5 |
| The sums and the server, before every change goes live | 337 | 337 |

## In a real browser, before every change goes live

### Menu

Checked in `tests/a-getting-around.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| MENU-01 | Lists every page and marks the one you're on |  |
| MENU-02 | Escape closes it and puts you back on the menu button |  |
| MENU-03 | Tapping outside closes it |  |
| MENU-04 | Tapping the page you're already on closes it |  |
| MENU-05 | The browser's Back closes it |  |
| MENU-06 | The Tab key stays inside it, both ways |  |
| MENU-07 | The page behind doesn't scroll |  |

### Tabs, links and titles

Checked in `tests/a-getting-around.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| NAV-01 | The bare address opens Live while games are on |  |
| NAV-02 | Links from before the site was rearranged still land on the right page | table, trades, waivers, players, league/luck, league/records, league/scoring, league/injuries |
| NAV-03 | A wrong or broken link never gives a blank page, an error or junk words | 36 different: nonsense, league/nonsense, stats/xyz, moves/%3Cscript%3E, live/0 and more |
| NAV-04 | Every page has its own browser title |  |
| NAV-05 | Back on a player's page opened from a shared link goes to the site, not away from it |  |
| NAV-06 | The chosen section is never half hidden in the row of sections |  |

### Search

Checked in `tests/a-getting-around.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| FIND-01 | Finds the name however people type it: no accents, capitals, spaces, full stops or apostrophes needed | 19 different: odegaard, gyokeres, sesko, ekitike, adam and more |
| FIND-02 | Nonsense says nobody matches, and a blank box says nothing |  |
| FIND-03 | Enter opens the top result |  |
| FIND-04 | Escape closes it |  |
| FIND-05 | The browser's Back closes it |  |

### Whose team you are

Checked in `tests/a-getting-around.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| TEAM-01 | A first visit asks which team is yours, and remembers |  |
| TEAM-02 | "Just having a look" stops asking and highlights nobody |  |
| TEAM-03 | A saved team that isn't in the league asks again |  |
| TEAM-04 | Works with the browser's storage blocked |  |
| TEAM-05 | With no team picked, every page still works and none of them says "your team" about nobody |  |

### Live: who's played, playing and still to play

Checked in `tests/b-live.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| LIVE-01 | Lineups are two teams side by side, keeper to forwards then bench, at every stage of a gameweek |  |
| LIVE-02 | The five states look different from each other without reading a word | light, dark |
| LIVE-03 | The key under each view names every state that's showing, in the same colour |  |
| LIVE-04 | Each side's line says how many have played, are playing and are still to play, and matches the dots |  |
| LIVE-05 | Every score is the sum of the players counting for it |  |
| LIVE-06 | The side behind is greyed, and the line under the score says who's ahead |  |
| LIVE-07 | A player whose match is off or who has no match says so once, not "Didn't play" as well |  |
| LIVE-08 | Expected points say they're from the deadline, so they aren't mistaken for the win chance now |  |
| LIVE-09 | Each player in a lineup shows the right state: on now, played or still to play |  |

### Live: getting about

Checked in `tests/b-live.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| LIVE-10 | The week you're looking at is in the link, so it survives a refresh and can be sent |  |
| LIVE-11 | The week stays when you switch between Matches, Table, Bonus and Fixtures |  |
| LIVE-12 | Back from a manager's page returns to the same week |  |
| LIVE-13 | From a match to a player's page and Back: the match is still open and the page hasn't moved |  |
| LIVE-14 | Your choice of Positions, Lineups or Pitch is remembered |  |
| LIVE-15 | You can't go before gameweek 1 or past the next one |  |
| LIVE-16 | When the gameweek moves on, an open page moves with it |  |
| LIVE-17 | "Team news is in" only shows while there's still a match to wait for |  |
| LIVE-18 | Every gameweek of the season so far opens with no junk and nothing off the side | matches, table, bonus, fixtures |
| LIVE-30 | Tapping a player who has started shows how he got his points, and one who hasn't shows his expected points |  |

### League pages

Checked in `tests/c-controls.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| LEAGUE-01 | Form: last 3, 5, 10 and all change the table, the sentence and the link |  |
| LEAGUE-02 | Form: a link to a run of weeks opens that run, and From can't end up after To |  |
| LEAGUE-03 | Table: following another manager's position, by the picker or by tapping their name |  |
| LEAGUE-04 | Table: names on the chart work from the keyboard |  |
| LEAGUE-05 | Table: stepping back stops at gameweek 1 |  |
| LEAGUE-06 | Odds: another manager and an earlier week both show their own numbers |  |
| LEAGUE-07 | Odds: the same every time you open the page |  |
| LEAGUE-08 | Head to head: changing either manager changes the page and the link, and you can't pick the same one twice |  |
| LEAGUE-09 | Recap: stepping back changes the week and the link, with a way back to the latest |  |
| LEAGUE-10 | Recap: every finished week opens from its link |  |
| LEAGUE-11 | Every manager page and every one of the 91 head to heads opens with no junk and nothing off the side |  |

### Stats pages

Checked in `tests/c-controls.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| STATS-01 | Luck: last 3 only counts the last 3 |  |
| STATS-02 | Luck: week by week for another manager |  |
| STATS-03 | Scoring: Show all opens the full list and closes it again |  |
| STATS-04 | Jump buttons land on the section, clear of the menu stuck to the top |  |
| STATS-05 | Scoring: managers level on points share a place |  |

### Moves pages

Checked in `tests/c-controls.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| MOVES-01 | Trades: show all, then only one manager's |  |
| MOVES-02 | The manager you filter by carries over to the other Moves pages |  |
| MOVES-03 | A link to one trade opens it, however old |  |
| MOVES-04 | Trade network: tapping a manager shows just their trades, by finger or keyboard |  |
| MOVES-05 | Trade checker: a fair swap gives both teams' change, and the link carries the deal |  |
| MOVES-06 | Trade checker: a keeper for a striker is refused, with the reason |  |
| MOVES-07 | Trade checker: changing partner keeps the players you'd send |  |
| MOVES-08 | Trade checker: a player twice in a link counts once |  |
| MOVES-09 | Trade checker: a link opened by the other manager is turned round for them |  |
| MOVES-10 | Trade checker: if a player has moved since the link was made, it says so |  |
| MOVES-11 | Trade checker and partners ask who you are if you haven't picked a team |  |
| MOVES-12 | Partners: works for another squad, and a suggestion opens in the checker ready filled |  |
| MOVES-13 | Suggestions: each position button shows only that position |  |
| MOVES-14 | Suggestions: never says to drop someone rated as high as the player coming in |  |
| MOVES-15 | Journeys: search finds a player, junk says nobody, blank goes back to the list |  |

### Draft and people

Checked in `tests/c-controls.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| DRAFT-01 | Redraft: Show more rounds gets to round 15 |  |
| DRAFT-02 | Steals and busts for one manager shows only their picks |  |
| PEOPLE-01 | A manager's page links to this week's rivalry |  |
| PEOPLE-02 | The luck sentence counts wins missed or gained, never losses |  |
| PEOPLE-03 | Player pages open for every kind of player: never played, left the league, banned, keeper, star, longest name |  |

### When FPL or the connection goes wrong

Checked in `tests/d-trouble.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| DOWN-01 | If a piece every page needs can't be loaded, it says so in plain words with a Try again button | config, league, game, players, trades, transactions, draft, ownership |
| DOWN-02 | Try again works once FPL is back |  |
| DOWN-03 | One bad moment sorts itself out when you come back to the page |  |
| DOWN-04 | Errors are never computer-speak: a web page instead of data, or no connection |  |
| DOWN-05 | If one part is missing, the page says which and the rest still works | fixture difficulty, every gameweek, one gameweek, two gameweeks, live scores, points by action, one week of points by action, a player's matches |
| DOWN-06 | Extras that can't be loaded are just left out, with no error | forecast, longer forecast, saved prediction, team sheets, main game league |
| DOWN-07 | If shirt pictures fail, the page and the share picture still work |  |
| DOWN-08 | Live scores that are old say so, instead of carrying a Live badge as if they were now |  |
| DOWN-09 | When FPL is down and we're showing an old copy, there's a warning with how old | league, ownership |
| DOWN-10 | Going offline keeps what's loaded, and other pages still open |  |
| DOWN-11 | While loading it says so, rather than a blank page |  |
| DOWN-12 | New data arriving doesn't move the page or lose a half-built trade |  |

### Every stage of the season, and odd weeks

Checked in `tests/e-season.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| SEASON-01 | Every page works: no errors, no junk words, nothing off the side, never empty | 15 different: Before the draft, Before gameweek 1, During gameweek 1, After gameweek 1, Between gameweeks and more |
| SEASON-02 | Once the season's over: no odds for games that don't exist, no waiver tips, and the waiver order says it's the last |  |
| SEASON-03 | With no trades in the league, Trades says so instead of showing an empty table |  |
| SEASON-04 | A player FPL added today is called a new player, never a number |  |
| SEASON-05 | Names with code in them are shown as words, never run |  |

### Deadlines

Checked in `tests/e-season.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| TIME-01 | Deadlines show in the time where you are | Europe/Dublin, America/New_York, Australia/Sydney, Asia/Kolkata |
| TIME-02 | The deadline box counts down and moves on the moment one passes | 2027-01-04T17:59:20Z, 2027-01-04T18:00:30Z, 2027-01-05T17:30:00Z, 2027-01-05T18:01:00Z |

### The numbers, worked out again from FPL's raw data

Checked in `tests/f-numbers.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| SUMS-01 | League table: order, points, won, drawn, lost, for and against |  |
| SUMS-02 | Every score FPL has is the sum of that manager's starting eleven, all 252 of them |  |
| SUMS-03 | Records: highest and lowest scores, and the biggest win |  |
| SUMS-04 | Luck: wins your scores deserved, wins you got, and the gap |  |
| SUMS-05 | Head to head: meetings, points and the every-week score, for all 91 pairs |  |
| SUMS-06 | Manager pages: record, points, high, low, average, lucky wins and unlucky losses, for all 14 |  |
| SUMS-07 | Draft: "in the squad now" counts picks who left and came back, for all 14 |  |
| SUMS-08 | "Left on the bench" is the same number on manager pages and on Stats > Lineups |  |
| SUMS-09 | Waivers: a player signed twice in one week has his points counted once |  |
| SUMS-10 | Live table: each manager's points and total, with this week's scores as they stand |  |

### Share pictures

Checked in `tests/g-share.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| SHARE-01 | Every Share button makes a sharp picture in every size, with no words cut off, no junk, and the site's address on it | 20 different: live/matches, live/table, league/table, league/power, league/recap and more |
| SHARE-02 | Pictures hold up with very long names and at every stage of a gameweek | Awkward names, Season over, Between gameweeks, All over, not confirmed yet |
| SHARE-03 | The pages with nothing to share have no Share button, and every other page has one |  |

### The share sheet

Checked in `tests/g-share.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| SHEET-01 | Save image downloads the picture with a sensible name |  |
| SHEET-02 | Escape closes it and puts you back on the Share button |  |
| SHEET-03 | The browser's Back closes it |  |
| SHEET-04 | On a phone, Share hands the picture over, and changing your mind isn't treated as an error |  |
| SHEET-05 | If the phone refuses to share, it says to save the picture instead |  |
| SHEET-06 | Where sharing isn't possible, only Save image is offered |  |

### Fits every screen

Checked in `tests/h-design.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| FIT-01 | Nothing sticks out of the side of the screen on any page | 320px wide, 360px wide, 390px wide, 430px wide, 768px wide, 1280px wide |
| FIT-02 | The league's name is readable in the header on the smallest phones, and your team picker is all there |  |
| FIT-03 | With the phone's text made 50% bigger, pages still fit and nothing overlaps the edge |  |
| FIT-04 | In an open match, nobody's name or match runs into his points | 320px wide, 360px wide, 390px wide |

### Easy to tap

Checked in `tests/h-design.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| TAP-01 | Every button and picker is at least 32px tall, and 24px wide |  |

### Easy to read

Checked in `tests/h-design.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| READ-01 | No accessibility faults on any page: contrast, names for buttons, labels, order, target size (WCAG 2.2 AA) | light, dark |
| READ-02 | Only the six text sizes in the design system are used, and nothing is smaller than 11px |  |
| READ-03 | Every page has one main heading and a heading for its content, in order |  |
| READ-04 | Colour is never the only sign: wins, losses and player states all have words or letters too |  |
| READ-05 | The same thing is called the same thing everywhere |  |
| READ-06 | No long dashes, "please" or computer words in anything the site says |  |

### Easy to use

Checked in `tests/h-design.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| USE-01 | Everything that works by tapping works from a keyboard, and you can see where you are |  |
| USE-02 | You can always tell where you are: one tab and one section are marked on every page |  |
| USE-03 | There is something to read on the first screen of every page: controls and hints take up less than two thirds of it |  |
| USE-04 | Tabs stay in reach when you scroll |  |
| USE-05 | Nothing moves for people who've asked their phone for less motion |  |
| USE-06 | A table that's wider than the screen says so and can be scrolled from a keyboard |  |
| USE-07 | Data isn't thrown away: the page appears in one go, without the layout jumping about |  |
| USE-08 | The whole app is light: under 250 KB of code to download |  |

### Looks the same as last time

Checked in `tests/i-looks.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| LOOK-01 | Every page looks as it did when it was last approved | 29 different: live/matches, live/table, live/bonus, live/fixtures, league/table and more |
| LOOK-02 | Dark mode looks as it did when it was last approved | live/matches, league/table, stats/luck, moves/suggestions |
| LOOK-03 | An open match looks as it did when it was last approved, in each view | Positions, Lineups, Pitch |
| LOOK-04 | The match share picture looks as it did when it was last approved | Phone size, Pitch |
| LOOK-05 | Small phones and tablets look as they did when last approved | 320px, 768px |

## On the real site, every morning

### The real site, with today's data

Checked in `tests/live-site.spec.ts`

| Case | What should happen | Tried with |
|---|---|---|
| REAL-01 | Every page opens with real data: no errors, no junk words, nothing off the side |  |
| REAL-02 | The site's data is fresh: no warning that FPL can't be reached |  |
| REAL-03 | Share makes a picture |  |
| REAL-04 | The plain http and www addresses go to the secure one, and the security settings are on |  |
| REAL-05 | Missing files and made-up players say "not found", not something misleading |  |

## By hand

These need a real phone, so no automated test can do them. Check them after any change to sharing or the header, and note the date.

| Case | What should happen | Last checked |
|---|---|---|
| HAND-01 | On an iPhone, Share on a match opens the phone's own share menu, and the picture arrives sharp in WhatsApp | Not yet |
| HAND-02 | On an iPhone, the share picture's header (logo, title, badge) looks right, with no odd circle behind it | Not yet |
| HAND-03 | On an Android phone, Share opens the phone's own share menu with the picture attached | Not yet |
| HAND-04 | With the site saved to an iPhone's home screen, the header clears the notch and the tabs work | Not yet |

## The sums and the server

Checked before every change goes live. Each line is what should happen.

<details><summary><code>shared/deadlines.test.ts</code> (7)</summary>

- upcomingDeadlines: comes from FPL's gameweek list
- upcomingDeadlines: shows what's closed and what's next
- upcomingDeadlines: moves on to the next gameweek once the team deadline passes
- upcomingDeadlines: is empty after the last deadline
- countdown: reads naturally
- nextDeadline: skips a gameweek whose waivers have already closed
- nextDeadline: is empty after the last one

</details>

<details><summary><code>shared/draft.test.ts</code> (16)</summary>

- pick reports (real draft): covers all 210 picks in order, ranking each by points
- pick reports (real draft): values each pick as its slot minus its points rank, so they balance out
- pick reports (real draft): ranks the top scorer first
- pick reports (real draft): grades all 14 managers on their 15 picks
- bestXIScore: plays only one keeper, however well the other did
- bestXIScore: always fields three defenders, even if they scored nothing
- bestXIScore: never plays more than three forwards
- draft-only table (real data): plays the same 5 gameweeks of fixtures for all 14 managers
- draft-only table (real data): includes every manager in the real league
- squad origins (real data): accounts for every point each manager has scored
- squad origins (real data): splits each current squad of 15, with nothing of unknown origin
- hindsight redraft (real data): replays each manager's picks with hindsight against everyone else's real picks
- hindsight redraft (real data): never suggests a player FPL added after the pick was made
- hindsight redraft (real data): fills all 210 picks with different players
- hindsight redraft (real data): gives each manager a legal squad of 2 GKP, 5 DEF, 5 MID, 3 FWD
- hindsight redraft (real data): takes the season's top scorer first

</details>

<details><summary><code>shared/expected.test.ts</code> (5)</summary>

- playerXPts: swaps goals, assists and clean sheets for their expected versions
- playerXPts: charges defenders for expected goals conceded
- playerXPts: gives no clean sheet chance under 60 minutes
- playerXPts: keeps real points for players who didn't play
- expectedLuck: replays the match on expected scores

</details>

<details><summary><code>shared/gameweek.test.ts</code> (3)</summary>

- buildGameweek: keeps 11 players who counted and 4 on the bench
- buildGameweek: applies FPL's auto-subs
- scores worked out from squads: match every head-to-head score FPL recorded in GW1-5

</details>

<details><summary><code>shared/injuries.test.ts</code> (3)</summary>

- injuriesNow: weights each flagged player by points per game and chance of missing
- missedGames: counts a regular who got no minutes while his club played
- missedGames: ignores the gameweek still being played

</details>

<details><summary><code>shared/lineups.test.ts</code> (3)</summary>

- bestXi: keeps one keeper and a legal formation
- lineupWeeks: finds points left on the bench and who should have swapped
- lineupWeeks: counts a perfect week and builds the table

</details>

<details><summary><code>shared/live.test.ts</code> (33)</summary>

- bonusFromBps: gives 3, 2, 1 to the top three
- bonusFromBps: shares first place and skips second
- bonusFromBps: shares second place
- bonusFromBps: shares third place
- bonusFromBps: gives all three a 3 if three tie for first
- bonusFromBps: matches FPL's official bonus for every GW5 match
- live scoring on GW5 (finished): reproduces every real H2H score using FPL's own subs
- live scoring on GW5 (finished): works out the same auto-subs FPL made, without being told
- live scoring on GW5 (finished): adds provisional bonus back if FPL hadn't confirmed it yet
- live scoring on GW5 (finished): marks every counting player as played or did-not-play once games are over
- live matches and table: builds all 7 GW5 matches
- live matches and table: gives the real table when the live scores are the final ones
- live matches and table: shows no squads before the deadline
- player stats and points breakdown (GW5): explains every player's points exactly
- player stats and points breakdown (GW5): keeps only the stats that happened
- player stats and points breakdown (GW5): knows who started, who came on and who went off
- player stats and points breakdown (GW5): doesn't mark a player as taken off while his match is still going
- player stats and points breakdown (GW5): tells players on the pitch from subs still sitting on the bench
- player stats and points breakdown (GW5): uses the team sheet to spot players left out of the squad, from kick-off
- player stats and points breakdown (GW5): calls a score settled only when nobody left could change it
- player stats and points breakdown (GW5): adds up points left on the bench
- player stats and points breakdown (GW5): finds each match's goals and cards with who did them
- league-wide views (GW5): knows the owner of every player in a lineup
- league-wide views (GW5): lists the best scores in counting XIs and the best stuck on benches
- league-wide views (GW5): shows each started match's BPS leaders with the bonus FPL gave
- league-wide views (GW5): shows nothing for matches that haven't started
- lineups as the manager set them: puts subbed-off starters back in the XI and subs back on the bench
- defconTable: lists who has earned it, then who is close, per started match
- fixtureImpacts: splits by side, adds provisional bonus and DefCon, best first
- double gameweeks: keeps each match's points apart, so a match report shows only that match
- bonus status: calls bonus provisional while FPL shows it live, and confirmed only once the match is checked
- weekStanding: matches GW5's real scores: median of all 14 and the place each one ranks
- weekStanding: gives tied scores the same place

</details>

<details><summary><code>shared/matchstory.test.ts</code> (8)</summary>

- before a gameweek: says how they did last time, whoever was at home
- before a gameweek: only looks back from the gameweek it's about
- before a gameweek: names the biggest gap by position, and the best one the other way
- during a gameweek: has nothing left to add once everyone's played, and counts who's next when they haven't
- after a gameweek: calls it an upset only when the winner wasn't fancied
- after a gameweek: mentions the bench only when a better XI would have won it
- after a gameweek: names the highest scorer, and the one who fell furthest short on the losing side
- the chance before kick-off: ignores the score and what's been played

</details>

<details><summary><code>shared/moves.test.ts</code> (38)</summary>

- with league 634's real data (GW1-5): judges every processed trade, newest first
- with league 634's real data (GW1-5): totals each side from its players and picks the right winner
- with league 634's real data (GW1-5): gives every manager a ledger row and counts each trade twice
- with league 634's real data (GW1-5): finds waiver battles with one line per manager and at most one winner
- with league 634's real data (GW1-5): counts every waiver claim in the season record
- with league 634's real data (GW1-5): counts a player's points once however many times he was signed
- with league 634's real data (GW1-5): knows how every currently owned player was acquired
- with league 634's real data (GW1-5): knows how every finished spell ended
- with league 634's real data (GW1-5): follows a drafted player through a trade (Sarr: drafted by Daire, traded to Michael)
- following a player through onward trades (real data): credits Daire's Saka with Szoboszlai, who he got for him the same evening
- following a player through onward trades (real data): never lets following chains change the overall trade table
- trades undone the same gameweek: treats Daire sending Saka back to Ross for Szoboszlai as an undo
- trades undone the same gameweek: leaves every other trade alone
- trades undone the same gameweek: no longer shows Saka passing through Daire
- trades undone the same gameweek: does not treat a later trade as an undo if it does anything else too
- trades undone the same gameweek: does not treat a swap back in a later gameweek as an undo
- trades undone the same gameweek: recognises the swap back whichever manager offers it
- players passed straight through: spots Daire having Saka for a moment in GW2 without him ever playing for Daire
- points rules: only counts points from the XI, and stops when the player leaves
- points rules: marks a trade pending until a gameweek has been played
- Adam's example: Ndiaye for Saka, then Saka straight on for Bruno: gives Daire the first trade, because Saka became Bruno
- Adam's example: Ndiaye for Saka, then Saka straight on for Bruno: gives Daire the second trade too
- Adam's example: Ndiaye for Saka, then Saka straight on for Bruno: agrees with the overall table, which counts Bruno once
- onward trades with more than one player, and drops: gives a player an equal share of what came back when he went with others
- onward trades with more than one player, and drops: stops following a player once he's dropped
- passing a player straight on in another trade: scores A as having turned X into Y, not charging S twice
- passing a player straight on in another trade: still counts S against C's trade partner normally
- waiver battles: shows each manager once, winner first, with what he's scored since
- waiver battles: ignores a player only one manager wanted
- trade verdicts over time: ends every trade's timeline on the card's verdict
- trade verdicts over time: has a point for every gameweek from the trade's own to the latest
- trade verdicts over time: matches the verdict as it stood after each gameweek
- trade verdicts over time: shows Ross pulling away from Daire on the 26 August trade
- trade verdicts over time: shows Daire coming from 5 behind on Michael's GW2 trade
- telling a trade's story: counts the lead changing hands, ignoring level weeks
- telling a trade's story: has no comeback when it's level now
- telling a trade's story: swings once the onward trade at the end of a chain pays off
- telling a trade's story: counts an onward trade made after the cut-off for nothing yet

</details>

<details><summary><code>shared/odds.test.ts</code> (11)</summary>

- seasonOdds (real data): gives every manager a full set of places
- seasonOdds (real data): names at least one selfie for next week and two lowest weeks per run
- seasonOdds (real data): is repeatable with the same seed
- seasonOdds (real data): keeps it open with 33 gameweeks left
- seasonOdds (made-up league): is certain once the season is over
- seasonOdds (made-up league): favours the stronger squad
- squadStrength: adds up the best valid eleven and skips injured players
- steadyPointsPerGame: doesn't trust one big game
- steadyPointsPerGame: barely moves a player with a run of games
- steadyPointsPerGame: treats a player who hasn't played as typical
- asOf: treats later gameweeks as not played

</details>

<details><summary><code>shared/power.test.ts</code> (11)</summary>

- power rankings (league 634, GW1-5): ranks all 14 managers once, strongest first
- power rankings (league 634, GW1-5): works out the season and recent averages from the real scores
- power rankings (league 634, GW1-5): plays everyone against everyone each week
- power rankings (league 634, GW1-5): adds up the weighted z-scores
- power rankings (league 634, GW1-5): puts Adam, top of the table with the most points, near the top
- power rankings (league 634, GW1-5): compares with the ranking a gameweek earlier, using the squads from then
- squad strength: is never less than what the squad actually scored
- squad strength: uses the squad as it is now, so a trade counts straight away
- power rankings edge cases: is empty before anyone has played
- power rankings edge cases: has no arrows after gameweek 1
- power rankings edge cases: scores level values as average

</details>

<details><summary><code>shared/predict.test.ts</code> (12)</summary>

- predictMatch: backs the side with more expected points, over eleven players
- predictMatch: has no winner when they're level
- predictMatch: leaves out injured players and scales doubts
- predictMatch: counts a double gameweek twice and a blank as nothing
- minutes and fixtures: takes off up to half for minutes, and 10% a step for difficulty
- minutes and fixtures: explains a player's points in steps that add up
- minutes and fixtures: gives an injured player nothing, even when FPL's forecast hasn't caught up
- minutes and fixtures: averages a double's two matches
- minutes and fixtures: changes nothing without the data, or with another gameweek's
- forecastPoints: picks the gameweek asked for, and nothing further ahead
- atDeadline: uses the saved numbers, not today's
- expected points while a gameweek is on: keeps the deadline's numbers when form moves, and drops anyone ruled out since

</details>

<details><summary><code>shared/recap.test.ts</code> (21)</summary>

- finished gameweeks: only lists gameweeks where every match has finished
- GW5 recap (real data): has every match and every manager's score
- GW5 recap (real data): picks the top and bottom scores
- GW5 recap (real data): finds the biggest win, the closest match, and the luck either way
- GW5 recap (real data): works out bench points from the squads
- GW5 recap (real data): names both players when two share player of the week
- GW5 recap (real data): follows the table: who moved and who's on a run
- signings and trades of the week (real data): counts a player signed, dropped and signed again in one week once
- signings and trades of the week (real data): judges the trade of the week exactly as its card's first week
- signings and trades of the week (real data): has no table moves in the first gameweek
- writing it up: has two to four headlines every week
- writing it up: follows the house style: no em dashes, names not pronouns, full stops
- writing it up: gives the same words every time for the same week
- writing it up: varies the wording from one week to the next
- writing it up: starts with Adam's 60 and the award order
- ties and missing squads: names everyone on the top score
- ties and missing squads: calls a draw the closest match
- ties and missing squads: skips awards that need the gameweek's squads or trades
- ties and missing squads: lists names the way people say them
- GW5 recap picture: leads with the first headline, then every result and up to six awards
- GW5 recap picture: names the winner first in each result

</details>

<details><summary><code>shared/results.test.ts</code> (18)</summary>

- scores (real data): has both sides of all 35 finished matches
- scores (real data): can be limited to a range of gameweeks
- form table: counts only the chosen gameweeks
- picked gameweek range: keeps a sensible range and trims it to what's been played
- picked gameweek range: ignores nonsense from a link
- picked gameweek range: leaves out weeks after the range as well as before it
- position summary: finds the high, the low and the biggest moves
- position summary: has no moves after one gameweek, and nothing for a stranger
- positions by gameweek: gives every manager a position every week, ending on the real table
- fixture luck: agrees with the real results
- fixture luck: expects at most half the league to win each week
- fixture luck: counts a score above the median as an expected win, and exactly the median as neither
- head to head: adds up both sides of every meeting
- head to head: knows when two managers meet next
- streaks: reads current and longest runs from results
- streaks: gets Adam's WWWLW right: current 1 win, best 3 wins, 3 unbeaten, 1 loss
- records: finds the highest and lowest scores
- records: only lists wins among biggest wins and lowest winning scores, and losses among highest losing

</details>

<details><summary><code>shared/rivalry.test.ts</code> (7)</summary>

- Daire v Ross (real data, GW1-5): finds their trades, with Ross ahead by the 26 Aug verdict
- Daire v Ross (real data, GW1-5): lists players who've been in both squads, with what each scored for both
- Daire v Ross (real data, GW1-5): keeps their real meeting and counts every week as if they'd played
- Daire v Ross (real data, GW1-5): only counts waiver battles both were in
- Daire v Ross (real data, GW1-5): marks the better side of each line of the tape
- any pair: reads the same from either side
- any pair: is empty where they've had nothing to do with each other

</details>

<details><summary><code>shared/scoring.test.ts</code> (5)</summary>

- toPointsBreakdown (real GW5): keeps only players with points-scoring actions
- toPointsBreakdown (real GW5): adds up to every player's total
- scoringTable: counts only the players who played
- scoringTable: adds up points by position for the players who played
- scoringTable: ranks gains biggest first and losses worst first

</details>

<details><summary><code>shared/share.test.ts</code> (23)</summary>

- match result card (GW5): shows both scores and says who won, by how much
- match result card (GW5): gives the phone picture the five best scorers from the XI that counted
- match result card (GW5): adds up each position, and they make the score
- match result card (GW5): lists both whole squads when full, bench apart, in team order
- match result card (GW5): puts both XIs on a pitch, keeper first
- match result card (GW5): shows both teams by position while it's live, and how each player stands
- match result card (GW5): gives everyone still to play a dash and his kick-off time
- match result card (GW5): keeps four facts for a phone and all of them when full
- match result card (GW5): puts expected points next to the real ones, and adds up the XI that was picked
- match result card (GW5): names the winner in the caption and makes a tidy file name
- what a points box means: has one look for each: on now, done, still to come, on the bench, didn't play
- what a points box means: only explains the ones on show
- prediction card: shows the predicted score, the winner and the chances
- prediction card: lists the whole XI when full
- prediction card: picks nobody when they're level
- whole gameweek card: is called what it is at that point
- trade verdict card (league 634): puts the verdict in the title and each side's points on its panel
- trade verdict card (league 634): calls a trade nobody has played since too early, with no numbers
- trade verdict card (league 634): says level when nobody's ahead
- text that fits: leaves text that fits alone and cuts the rest short with an ellipsis
- text that fits: never splits an emoji or an accented letter
- text that fits: wraps onto lines and cuts the last one short when there are too many
- text that fits: makes file names from anything

</details>

<details><summary><code>shared/standings.test.ts</code> (5)</summary>

- computeStandings (league 634 after GW5): has all 14 managers
- computeStandings (league 634 after GW5): matches FPL's own won/drawn/lost, points and ranks
- computeStandings (league 634 after GW5): counts matches played correctly (the API says 38)
- computeStandings (league 634 after GW5): maps league entry ids to team entry ids
- computeStandings (league 634 after GW5): can show the table as it stood after an earlier gameweek

</details>

<details><summary><code>shared/tracker.test.ts</code> (6)</summary>

- pointsHistory (real fixture list): counts each manager once per gameweek per run, four forfeits and three prizes per run
- pointsHistory (real fixture list): stacks the lines in order and lets them rise through the season
- pointsHistory (real fixture list): near the end, matches its own definitions
- pointsHistory (real fixture list): asks a weaker squad for more points
- pointsHistory (real fixture list): is repeatable with the same seed
- pointsByWeek: adds 3 for a win and 1 for a draw, week by week

</details>

<details><summary><code>shared/trading.test.ts</code> (21)</summary>

- ratings: are the waiver suggestion numbers once draft rank stops counting
- draft rank: expects more from a higher draft pick
- draft rank: lifts a highly ranked player's numbers and pulls a low ranked one's down
- draft rank: fades as the starts pile up
- draft rank: gives nothing to a highly ranked player who isn't playing
- draft rank: counts the draft rank weighted 4 starts to his own starts
- draft rank: are 0 for anyone who's out
- bestXI: gives all 14 squads a valid XI of 11
- bestXI: finds the highest total of any valid XI
- tradeEffect: knows like for like when it sees it
- tradeEffect: costs nothing to send a bench player for a worse one
- tradeEffect: can lose rating and still improve the XI
- tradeEffect: changes nothing when nothing moves
- leagueStrength: compares a 1-4-4-2 in every squad
- leagueStrength: ranks every position 1 (strongest) to 14
- leagueStrength: puts everyone not in the best XI on the bench
- bestSwap: reports the same XI changes as the trade checker
- bestSwap: finds the best 1-for-1 or 2-for-2 there is
- tradePartners: lists up to five other managers, best first
- tradePartners: only swaps fit players the two of them own, like for like, and always helps the viewer
- tradePartners: says where each partner is stronger, by league rank

</details>

<details><summary><code>shared/waivers.test.ts</code> (10)</summary>

- clubDifficulty: rates all 20 clubs 1 to 5, four clubs each
- fixtureRun: gives each club its next three fixtures in order
- fixtureRun with FPL's ratings: uses the official difficulty for the right side
- waiverSuggestions: only suggests fit, unowned players who've played
- waiverSuggestions: is sorted best first
- weakestAt: drops an injured player before a fit one
- weakestAt: goes by the full rating, not form alone
- freeAgentSignings: lists every accepted free agent move, newest first
- freeAgentSignings: gives a player's points to the latest signing when he's signed twice in a week
- draftDay: finds the auto picks and times every pick but the first

</details>

<details><summary><code>shared/winchance.test.ts</code> (11)</summary>

- winChance: is certain once nothing is left
- winChance: is even when both sides are level with the same left to play
- winChance: favours the side with more players to come
- winChance: doesn't get carried away by expected points, but keeps full credit for points scored
- winChance: ignores bench players who don't count, and counts part of a game in progress
- teammates: widens the spread when one side's defenders share a club
- teammates: is less sure when the leader has a back line that could all blank together
- teammates: cancels out when both sides own defenders from the same club
- usualPoints: blends half and half with FPL's forecast and splits it over a double
- usualPoints: falls back to our own number without one
- asPercents: adds up to 100

</details>

<details><summary><code>shared/words.test.ts</code> (2)</summary>

- pts: says pt for one, either way
- pts: says pts for everything else

</details>

<details><summary><code>shared/world.test.ts</code> (6)</summary>

- leagueFrom: reads every finished week of a head to head league, and its biggest wins
- leagueFrom: skips leagues that never drafted or have one team
- leagueFrom: builds a classic league week by week, keeping earlier weeks
- picksFrom: orders picks and points each at its manager
- worldStats: counts scores, draft positions, trades and pick-ups
- helpers: quantiles and beats

</details>

<details><summary><code>worker/archive.test.ts</code> (6)</summary>

- nextJob: starts with injury news, then the daily copies
- nextJob: catches up finished gameweeks in order, but not the one being played
- nextJob: keeps going with a history crawl in progress, and repeats news hourly
- ownershipChanges: records new owners and players released, not unchanged ones
- statusKey: changes when the news or chance changes
- runArchive: does nothing without a database

</details>

<details><summary><code>worker/index.test.ts</code> (43)</summary>

- worker: serves the site for non-API paths
- worker: returns config from settings
- worker: fetches the right FPL address and wraps the data
- worker: reuses a fresh copy instead of asking FPL again
- worker: asks FPL again once the copy is too old
- worker: serves the old copy marked stale when FPL fails
- worker: falls back to the saved KV copy in a fresh isolate
- worker: says so clearly when FPL is down and nothing is saved
- worker: rejects unknown routes and writes
- gameweek route: builds points and squads for every manager
- gameweek route: keeps a finished gameweek for good, even after the memory cache is gone
- gameweek route: refreshes the gameweek that's still going
- gameweek route: says no to gameweeks that haven't started
- trimPlayers: shrinks the 1 MB player list to what the site needs
- addresses and headers: sends plain http to https, keeping the address
- addresses and headers: fixes www and http in one step
- addresses and headers: leaves a copy running on your own machine alone
- addresses and headers: puts the security headers on pages and answers
- addresses and headers: says not found for a missing file, but serves the site for any other address
- when FPL misbehaves: says a player doesn't exist rather than that FPL is down
- when FPL misbehaves: doesn't make everyone wait for it: one try, then the same answer for 15 seconds
- when FPL misbehaves: only remembers a missing shirt when there really isn't one
- www: redirects to the bare domain, keeping the path
- live route: serves recent minutes and match difficulty for the predictions
- live route: serves a saved prediction, and says so when there isn't one
- live route: returns trimmed live data with every manager's lineup
- live route: still works before the deadline, when lineups are hidden
- live route: refreshes scores every 30 seconds while games are on, but not the locked lineups
- live route: keeps asking for a lineup that failed to load
- live route: tells the browser to keep a copy only as long as the server would
- live route: takes the match minute from the main game, as the Draft API sends 0
- live route: refuses gameweeks too far ahead
- trimClassic: keeps name, rank and total for every manager
- trimForecast: keeps FPL's expected points for the current gameweek by player code
- trimForecast: adds the next gameweek's when there is one
- team sheets route: lists who starts and who's on the bench once a sheet is out
- team sheets route: doesn't ask about matches that are hours away
- team sheets route: shows nothing for a match whose sheet isn't out yet
- toTeamSheets: reads starters and subs
- toTeamSheets: keeps the good matches when others are half-published or oddly shaped
- trimPlayerSummary: keeps one row per match, oldest first
- trimPlayerSummary: turns FPL's fields into numbers
- trimPlayerSummary: copes with a player who hasn't played

</details>

<details><summary><code>worker/predictions.test.ts</code> (3)</summary>

- shouldSave: only in the six hours up to the deadline, 90 minutes before the first match
- what gets saved: keeps form, average and fitness, with anyone injured or banned at 0
- savePrediction: saves the two halves in turn, each time replacing the last copy

</details>
