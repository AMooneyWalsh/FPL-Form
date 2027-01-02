# Design system

The rules for how the site looks. **Read this before changing anything visual.** Every Claude session starts without memory of how the last one styled things, and that is how the site drifted to 16 text sizes and green meaning six different things (see `docs/ux-review-2026-10-10.md`). This file is the shared memory.

See it all on one page at **`#/styleguide`** (not in the menus), in light and dark. Tokens live at the top of `app/src/styles.css`; shared pieces live in `app/src/bits.tsx`.

## The three rules

1. **No raw values.** Below the token block in `styles.css`, never type a hex colour, `rgba()`, a `font-size` in px or a `border-radius` in px. Use a token, or add one to the token block (light *and* dark) and to the style guide page. The only exceptions are text inside SVG charts (drawn in chart units) and the 2px yellow/red card shapes.
2. **Colour means something.** Pick the token by what it means, never by what colour you want.
3. **Reuse before you build.** If a piece below fits, use it. If you need something new and it will appear in more than one place, add it to `bits.tsx` and the style guide.

`npm run browser` checks most of this by itself: text sizes, contrast in both modes, tap targets, widths from 320px, and a saved picture of every page (see `test-cases.md`). If a page is meant to look different, look at the new pictures and save them with `npm run looks`.

Also check before merging: `grep -nE "#[0-9a-fA-F]{3,6}\b|rgba\(|font-size: [0-9]|border-radius: [0-9]+px" app/src/styles.css` should only find the token block, the SVG chart text and the card shapes.

## Colour

| Meaning | Tokens | Used for |
|---|---|---|
| Surfaces | `--bg`, `--surface`, `--text`, `--muted`, `--line`, `--scrim` | Page, cards, text, hints, borders; `--scrim` dims the page behind the side menu |
| Brand | `--brand`, `--brand-text`, `--on-brand-subtle`, `--on-brand-line` | The purple header and tabs only |
| Selected | `--active-bg`, `--active-text` | The selected chip in a menu or filter |
| **You** | `--mine`, `--mine-edge`, `--mine-text`, `--on-mine-edge` | Your row, card, name or pill. Always purple. |
| **Good** | `--good` (fills), `--good-ink` (words), `--good-bg`, `--good-text` | Wins, plus points, top third of the league, a claim won, "Starting" |
| Neither | `--neutral` | Draws, nothing either way |
| **Bad** | `--bad` (fills), `--bad-ink` (words), `--bad-bg`, `--bad-text` | Losses, minus points, bottom third, "Out", errors |
| Warning | `--warn-bg`, `--warn-text` | Doubtful players, "Bench", stale-data notices |
| **Live** | `--live` | Happening now (same red as bad, by football convention) |
| Done | `--played`, `--on-played` | The points box of a player who has finished: the strongest box there is after red, dark on light and light on dark. It was pale grey, and the owner couldn't tell who had already played |
| Logo | `--spark` | The ball in the logo, and the green end of the line under the header |
| Text on fills | `--on-color` (white), `--ink` (dark) | Text on a solid coloured badge |
| Football | `--bonus`, `--yellow-card`, `--fdr-1` to `--fdr-5` | Bonus badge, cards, fixture difficulty |
| Match sides | `--side-home`, `--side-away` | The two sides of a match as bars: win chance, points by position |
| Pitch | `--pitch`, `--pitch-stripe` | The pitch view only |
| Charts | `--series-1` to `--series-4`, `--net-edge` | Series 1 is always the viewer, series 2 whoever they compare with |
| Chance grids | `--good`, `--neutral`, `--bad` mixed into `--surface` | League > Odds "Every finishing place": prize places green, mid-table grey, forfeits red, darker = likelier |

**Words or fill?** `--good` and `--bad` are for filled shapes with white words on them. For coloured words on a card use `--good-ink` and `--bad-ink`, which are lighter in dark mode so they can be read.

Things that are **not** green: your own row (purple), links (text colour with a soft underline), the active tab (white underline), deadlines (white).

**"You" looks the same everywhere:** a `--mine` tint with a 3px `--mine-edge` bar on the left (rows), or a `--mine-edge` border (cards). Your name is bold `--mine-text`.

## Text sizes

Six sizes and no others.

| Token | Size | Use |
|---|---|---|
| `--fs-xxl` | 32px | Scores: a live or finished match, and the head to head |
| `--fs-xl` | 22px | Fixture and predicted scores |
| `--fs-lg` | 18px | Site title, managers' names on a match, section titles (`h2`), stat tile numbers, big verdicts |
| `--fs-md` | 15px | Body text, names in lists, tabs |
| `--fs-sm` | 13px | Hints, details under a name, table text, chips |
| `--fs-xs` | 11px | Tags, badges, uppercase column headings. Nothing longer than a few words. |
| `--fs-input` | 16px | Every input and dropdown. Below 16px, iPhones zoom in when you tap it. |

Weights: 400 body, 600 names and labels, 700 numbers that matter and small headings, 800 section titles and scores. Small headings (`h3`, groups in a lineup) are capitals with .06em between letters.

## The site and the share pictures are one thing

A picture in the group chat should look like the page it came from, and the other way round:

- The header is the logo, a small line in capitals, then the title, with the green to purple line under it.
- A score is 32px and heavy. The side behind goes grey, and a line under it says who's ahead.
- How a player stands is always the same five boxes (`.pt-pts`): **playing** filled red, **on the bench** white with a red edge, **played** solid, **to play** hollow, **didn't play** dashed. In a lineup, anyone on the pitch now also has his row tinted red. Wherever they appear, `StateKey` sits below.

Change one, change the other (`app/src/share.ts`).

**A match is two teams facing each other, by position.** One manager on each side, keeper to forwards, then the bench, at every stage of a gameweek. On 2 January 2027 lineups were regrouped by who was on now, still to play and done. The owner said that lost "a fundamental part of the view". Show how a player stands on the player himself, and never regroup the teams around it.

## Spacing and corners

- Spacing: `--sp-1` 4px, `--sp-2` 8px, `--sp-3` 12px, `--sp-4` 16px, `--sp-5` 24px, `--sp-6` 32px. New CSS uses only these. Some older dense Live rules still use 2, 3, 6 or 10px; tidy them when you're in there anyway.
- Corners: `--r-sm` 4px (tags, badges, W/L chips), `--r-md` 8px (inner panels, inputs), `--r-lg` 12px (cards, tables, notices, tiles), `--r-pill` (chips, owner pills). `50%` for dots and round buttons.
- Page side gutter is 16px. Nothing scrolls sideways at 360px.
- Tap targets: at least 32px tall for anything you tap on purpose (chips, buttons, dropdowns). Inline names in text are the exception.

## Building blocks (`app/src/bits.tsx`)

| Piece | What it's for |
|---|---|
| `SubNav` | The sticky chip menu under the tabs. One per tab. |
| `MenuButton` (`SiteMenu.tsx`) | The ☰ in the header: every page grouped by tab, each with a one-line `hint`. Tabs and menu both read `SITE`, so a new section only needs adding to its tab's `*_VIEWS` list with a hint. |
| `Segmented` | A slim switch between two to four views of the same thing inside a card (Positions / Lineups / Pitch on a predicted match). Not for page sections (`SubNav`) or filters (`.chips`). |
| `SectionHead` | A section title (`h2`) with its controls on the right (Show filter, picker, Live tag). |
| `Explainer` | "How this works": anything longer than one line of hint goes in here, folded away. Numbers first, explanation on request. |
| `FoldSection` | A titled group that folds away with a count, e.g. "Gameweek 5 · 12 battles". Newest open, older folded. |
| `.fold-btn` | The tappable top of a card that opens and folds it (trade cards, Live fixtures and bonus). Folded, it shows a one or two line summary. Never put links inside it. |
| `Tag` | Small status label. Tones: `good`, `warn`, `bad`, `neutral`, `mine`, `live`. |
| `InjuryFlag` | Out / Ban / 75% next to a player's name (a `Tag`). |
| `StatTile` | One number with a label and optional league rank. Put 2 to 4 in a `.stat-row`. |
| `ScrollTable` | Every data table goes in one. On a phone it scrolls sideways with the first column frozen and fades the edge that has more. Until it has been scrolled, a small "Swipe the table for more columns →" line sits under any table with columns off the right edge. |
| `RowNo` | A place or pick number at the start of a frozen first cell ("1", "3rd"). |
| `ShowFilter` | "Show: Everyone / Me / any manager" for long lists. Shared across pages. |
| `PlayerName`, `Manager` | Every player and manager name, always a link to their page. Never inside a button. |
| `Pts` | A points number; `signed` shows +/- in good/bad colours. |
| `ShareButton` (`ShareButton.tsx`) | The small quiet "Share" pill. Draws a picture of a match, trade or manager and opens a preview with Share and Save image. Give it `full` too and the preview offers "Phone size" or "Full data" (`.chips.share-size`), plus "Pitch" for matches. Never inside a `.fold-btn` or a link. See `docs/share-cards.md`. |
| `PredictedTeams` pitch boxes (`.pt-pts`) | The box behind a player's points says how he stands: red playing, solid played, hollow to play, red outline on the bench, dashed (shirt faded) didn't play. `.row` is the same box on a card. Same on share pictures, with a `StateKey` for the ones on show. |
| `PageShare` (`ShareButton.tsx`) | The whole-page picture: a `.page-share` row (hint on the left, "Share page" on the right) above the first section, so it never sits on top of a section's own Share. |
| `OnThisPage` | "On this page" jump chips, built from the page's section `h2`s. Shows itself only with 3 or more sections. Use on long pages. |

CSS-only patterns: `.card` (and `.mine-card`), `.table-wrap` + `table.data` (with `tr.mine`), `.notice` / `.notice.warn` / `.notice.error`, `.chips` + `.chip-btn`, `.form` + `.chip.W/D/L`, `.fdr-1..5`, `.hint`, `a.link`.

## Tables

- Every table is a `ScrollTable` around a `table.data`. Never hide columns on small screens (the old `hide-narrow` is gone); a table that's too wide scrolls.
- Column order: first, who the row is about, with their place or number as a `RowNo` (this column is frozen). Next, the one number that matters most (points, net, pick-up points), so it's always on screen. Then the rest, most useful first.
- Nothing wraps inside a table. Long names trim with "…" (see `.standings .team-names`).
- Your row: `tr.mine`.

## Long lists

- Anything that grows all season (trades, waiver battles, matches) folds. Show the newest or most relevant open and the rest as one or two line summaries you tap to open.
- What starts open: things happening now (a live match), and things about you (a match with your players in it). Open/closed is only a starting point; once someone taps, leave it alone, even when the data refreshes.
- Matches are listed by day in kick-off order, with day headings ("Today", "Saturday 17 October") and each kick-off time, before, during and after the gameweek.
- Lists that grow without end (every trade) show the newest 10 and a "Show all N" button.
- Section menus (`SubNav`) fade at an edge when there are more chips past it.

## Words

- Plain English. No jargon a new friend wouldn't know (we replaced "on paper" with "in all", "drop gone" with "void", "vs slot" with "vs draft spot", "outbid" with "lost out"); if a number needs a name, explain it in an `Explainer`.
- One line of `.hint` under a section title at most. Anything longer goes in an `Explainer`.
- Points always through `pts()` (`shared/words.ts`): "1 pt", "2 pts".
- Friendly and a bit cheeky ("Jammiest", "Most robbed") is the house style. No em dashes. It's "lineups", never "line-ups".
