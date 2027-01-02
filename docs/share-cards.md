# Share cards

## The look (1 Jan 2027 audit)

The owner asked for "a consistent, professional visual identity. Not shitty huge font sizes, or lazy bland empty graphics. High standards". Every picture goes through one renderer, so keep it that way:

- **Band**: the site's mark, league name and title together, tag on the right, faint pitch markings, a green to purple line under it. Same on every picture. Footer: site name left, date and time right (live numbers go out of date).
- **Type**: nothing above `--fs-xxl` x 1.15 (the score). Names and lists `--fs-sm`/`--fs-md`, labels `--fs-xs`. Long text shrinks a little (`fitted`) before it's ever cut.
- **Never clip on the canvas.** The owner's iPhone ignored it and the header circle ran on below. Paint over, or draw the exact shape.
- **Spell out xP** once per picture ("xP: expected points").
- **No empty space**: if a picture is mostly padding, it's missing something worth saying.
- Players always come with their shirt (`shirt` on a row, `looks` in `shareNames`), loaded before drawing, club letters if one fails.

## A match picture depends on the gameweek

The owner: "sharing pre / during / post GW will have different expectations". All of them open with the same `scoreboard`; `matchstory.ts` picks the facts and `matchBlocks` the rest.

| | Before | During | After |
|---|---|---|---|
| Question it answers | Who should win, and why? | Who's going to win, and who's left? | How was it won? |
| Scoreboard | Predicted score, chances | Score, players to play, live chances | Score, margin, xP |
| Facts | Last five average (a number each side), last meeting, biggest edge by position | On course for, next kick-off and who's in it, star so far | Upset, bench that would have won it, star, let-down, table moves |
| Phone size | Ones to watch, position by position | Both teams by position, like the page, with each player's state, and his match under his name (kick-off time, then the score) | Top scorers, position by position |
| Full data | Whole XI by position | The phone one plus the bench, all facts and position by position | Same |
| Pitch | Expected points | Points and state by colour | Same |

Records on a match still going on leave that match out (`standing` in `LivePage.tsx`), on the page too. "On course for" and the win chance use the deadline's expected points, so they agree with the xP beside them (`liveExpected`).

**Share all** (Live > Matches heading, `roundShare` and `roundCard`) is the whole gameweek on one picture: predictions, then scores with players left and chances, then results with the week's facts.

A "Share" button on almost every section of the site: Live matches and the Live table, stars and regrets, opened trade cards, manager pages, the season tracker, and the section headers of every table and leaderboard (league table, form, luck, streaks, records, power rankings, odds, prizes and forfeits, head to head, trading, turnarounds, waiver record, draft grades, steals and busts, original squads), and one per round of the hindsight redraft (`redraftRoundCard` in `DraftPage.tsx`, button on each round's heading row). It draws a picture of that thing, shows a preview, and then opens the phone's share sheet (WhatsApp included) or saves the image where sharing isn't supported. The pictures are for the league chat, so the site only gets one small line at the bottom ("draftyinhere.com"), like the awards graphics in `scripts/awards/`.

## How it works

Three layers, so the words can be tested and the drawing reused:

1. **`shared/share.ts`: what goes on the card.** A `ShareCard` is plain data: a purple band (`kicker`, usually the league name, then `title`, optional `subtitle` and `tag`), a list of `blocks`, the `caption` sent with the picture and a `file` name. Builders here make the match card (`matchCard`), the predicted match card for games not yet kicked off (`predictionCard`) and the trade card (`tradeCard`); tests in `shared/share.test.ts` run them on real GW5 and trade fixtures. Also here: `trimToWidth` / `wrapToWidth` (long names are cut short with "…", never split mid-emoji) and `slug`.
2. **`app/src/share.ts`: the drawing.** `drawShareCard(card)` draws on a canvas, `shareImage(card)` returns a PNG blob. No libraries, just Canvas 2D.
   - The picture is the site drawn 432px wide at 2.5x: 1080 wide, and every size, space and corner token is used ×2.5. It was 360 at 3x until 1 Jan, which made the type huge and cut names.
   - Colours are whatever tokens the page is using at that moment (`pageTheme`, from the computed style), so a picture is dark when the viewer's phone is in dark mode and light otherwise (owner's request, Dec 2026). No colours are typed in TypeScript.
   - Font: the site's own stack, read from `body`.
   - Height grows with the content. Aim for about 1600 or less for phone size; match pictures are 1500 to 1950, full and pitch ones 2000 to 2400.
3. **`app/src/ShareButton.tsx`: the button and preview.** `<ShareButton what="Ben v Joe" card={() => ...} />`. `card` only runs on tap, so the picture is of that moment. The preview sheet is rendered into `document.body` (like the search sheet), draws the picture, then offers:
   - **Share**, only where `navigator.canShare({ files })` is true (phones). It calls `navigator.share({ files: [png], text: caption })` straight from its own tap, which iPhones insist on; that's why there's a preview step instead of sharing from the first tap. Cancelling the share sheet is ignored; any other failure shows a notice suggesting Save image.
   - **Save image**, always: an `<a download>` on a blob URL. The URL is revoked when the sheet closes.
   - A hint that pressing and holding the picture also copies or saves it.

The season tracker card is built in `SeasonTracker.tsx` (`seasonShareCard`, button under the panel): it shows the chosen manager and week, the chart up to that week, and the season odds against "in their spot", exactly as the panel does.

Section cards (tables and leaderboards) are built where their numbers already are, with the helpers in `app/src/shareCards.ts` (`sectionCard` for the league-name band, `standingsCard` for the league and form tables, `who`, `signed`, `toneOf`, `linesRows`). The button goes in the section's `SectionHead`, on the right. Tables of 14 managers come out about 1650 tall; that's fine for chat apps, which show them whole when tapped.

The manager card is built in `ManagerPage.tsx` (`managerShareCard`), because it reuses that page's season summary and `rankOf` league ranks, so the picture says exactly what the page says.

## Phone size and Full data (14 Dec)

The owner asked for a choice on every Share button: the phone-friendly picture, or one with all the data. `ShareButton` (and `PageShare`) take `card` (phone size) and an optional `full`. When `full` is given, the preview has a "Phone size / Full data" switch above the picture; the last choice is remembered in localStorage (`share-size`). Both builders are captured at the tap, so a live page updating underneath doesn't redraw the picture.

- Phone size: a 1080-wide portrait card, the few columns that matter, top 3 to 5 in lists, `columns` blocks stacked (`stacked()` in `shareCards.ts`).
- Full data: usually `wide: true`, every column the page shows, every row or a top 10, lists side by side. The league and form tables' old wide pictures are now their full versions; `standingsPhoneCard` is the phone one. Matches also get "Pitch", first when the match is open on its Pitch view. The finishing places grid's phone version groups places (1st, 2nd, 3rd, Mid, Bottom 4).
- No `full` (no switch) where the picture already shows everything: streaks, a single trade, the redraft round, manager and season tracker cards.
- The table renderer now shrinks every column, labels included, if many long labels would otherwise squeeze the name column out.

## Blocks

| Block | What it draws | Used by |
|---|---|---|
| `scoreboard` | Both sides, the score, who's ahead, xP, a chance bar. | Every match picture |
| `facts` | Short lines with what each is about in front. | Match, whole gameweek |
| `squads` | Two columns of players: shirt, name, points box (coloured by state), xP, bench dimmed below. | Match |
| `battle` | Position by position, bars out from the middle, a line at what was expected. | Match |
| `pitch` | Both XIs on a pitch with the same points boxes and a key. | Match |
| `scores` | Every match of a gameweek, one to a row. | Share all |
| `versus` | Two panels side by side: name, detail, a big number, optional badge and note, then rows. `highlight` makes a panel green (winner). Rows line up across both panels. | Trade |
| `stats` | Tiles like `StatTile`, with optional league rank coloured by tone. Four across uses `--fs-lg` (like the site); fewer get bigger numbers. `columns` to wrap. | Manager |
| `form` | A label and W/D/L chips. | Manager |
| `lines` | A card of "label ... value" rows under an optional title. `mine` picks out the viewer's row in purple. | Records, steals and busts, stars and regrets, turnarounds, recap |
| `table` | A table like `.data` on the site: small capital column labels, the first column a name on the left, the rest numbers on the right (as wide as their widest entry). Cells can carry a tone, `mine` rows are purple, `strong` picks the bold column (default the last), optional `note` under it. `compact` uses smaller text for wide tables of names. A cell's `sub` adds a small grey line under it (the row grows to fit), e.g. where a redraft player really went. When columns don't fit, the name column keeps what it needs (up to a third) and the others shrink, cutting long entries with "…" but never narrower than their label. | Every table and leaderboard card |
| `headline` | One big statement with a line or two under it. | Style guide example |
| `tracker` | The season tracker chart: five bands (as edges per gameweek), everyone's lines faint, theirs on top, a marker on the chosen week. Band names go right of that week so they never sit on a line. | Season tracker |
| `outcome` | A small table: Top 3 / Mid table / Bottom 4 across, one row per bar (title, numbers, green/grey/red bar), the `main` row bigger, optional footnote (up to 3 lines). | Season tracker |
| `heat` | A shaded grid: names down the left, one tinted cell per column. Each cell has a `tone` (green / red / grey when none) and a `mix` from 0 (card colour) to 1 (full colour); strong cells get white bold text, `tiny` ones grey. Column labels take their tone's text colour. `rowHeight`, `big` and an optional `note`. | Odds > Every finishing place |

| `boards` | Leaderboard cards in a grid (`columns` across) under group headings: title, hint, then name, bar (`fill` 0 to 1, green, purple for you) and number per row. Groups flow left to right and wrap when they don't fit. Names get the width the longest needs. | Stats > Scoring whole-tab picture |
| `columns` | Stacks of blocks side by side (`weights` for unequal widths), for whole-page pictures on wide cards. A table needs about half the card for five columns. | "Share page" pictures |
| `pills` | One card of labelled rows of pills ("Ben -9"), numbers in the block's tone, yours purple. | Stats > Scoring, points thrown away |

Tones are meanings, as on the site: `good` green, `bad` red, `neutral` grey, `live` red. Tags and badges are outlined while something can still change (live, or FPL hasn't confirmed the gameweek) and solid once final, like the W/L chips on Live.

## Adding a new card (e.g. the weekly recap)

1. Write a builder that returns a `ShareCard`. If it only needs `shared/` data, put it in `shared/share.ts` with a test; if it needs a page's own sums, put it next to them, as the manager card does.
2. Use the blocks above; add a new block kind only if none fits (a type in `shared/share.ts`, a draw function in `app/src/share.ts`, and an example on `#/styleguide` via `exampleShareCard`).
3. Put `<ShareButton what="..." card={() => yourCard(...)} />` where it belongs, never inside a `.fold-btn` or a link. Use `shareNames(data)` for names.
4. Check the picture: open it on `#/styleguide` or the page, or use a headless browser to tap the button and save the preview image's blob. Plain English, no em dashes, no cut names, no big empty areas.

## Browser support

- Sharing files: Safari on iPhone (iOS 15+) and Chrome on Android. Desktop browsers mostly can't, so they get Save image only.
- Some apps on iPhone have been known to drop the caption text when a picture is shared with it. The picture always goes; the caption is a bonus.
- Drawing needs only Canvas 2D (`roundRect` isn't used, so older iPhones are fine). Letter spacing on the small capitals is skipped on browsers without `ctx.letterSpacing`.


**"Share page"** (`PageShare` in `ShareButton.tsx`, a row above the first section with the hint "Everything on this page as one picture") draws everything on a page as one wide picture. The owner asked for it after the Scoring one, "wherever makes sense": pages made of several sections that tell one story.

- Stats > Scoring (`wholeCard` in `ScoringView.tsx`): all twelve leaderboards in full (Attack and Overall, then Defence, then By position) and the points thrown away, about 2160 × 5900. Styled on stats-site screenshots the owner liked.
- Stats > Records: streaks table and all five record lists.
- League > Odds: everyone's odds, plus prizes, forfeits and weekly punishments. The finishing places grid keeps its own wide picture.
- Moves > Trades: the trading table, most one-sided trades and biggest turnarounds.
- Stats > Luck: fixture luck next to the expected points table.
- Stats > Injuries: right now next to season so far.

Single-section pages (league table, form, waivers, draft views) don't need one: their section's Share already is the whole page.

A card with `wide: true` is drawn landscape, twice the usual width and only as tall as it needs, for big grids that would be unreadable squeezed onto a phone-shaped card (the finishing places grid, and the league and form tables, which show team and manager names, form chips, W/D/L, +/-, points scored and points like the site). A table cell's `form` draws W/D/L chips; a `sub` on the name cell puts a grey line under the name and centres the rest of the row.
