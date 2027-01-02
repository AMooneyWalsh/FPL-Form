# Design and usability test, 2 January 2027

The same approach as the bug test: written cases, the whole site, and everything checked again on every change. The cases are in [`test-cases.md`](test-cases.md) under "Fits every screen", "Easy to tap", "Easy to read", "Easy to use" and "Looks the same as last time". This page says which standard each one comes from, what was found, and what's still open.

## The standards

| Standard | What it asks for | Where we stand | Cases |
|---|---|---|---|
| [WCAG 2.2 AA](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), the accessibility standard | Readable contrast, names on every control, works from a keyboard, things to tap at least 24px | Passes the automated checks on all 29 pages, light and dark. 27 of 58 failed before | READ-01, USE-01, USE-06 |
| Apple (44pt) and Google (48dp) touch guidance | Bigger targets than WCAG's minimum | Main controls are 44px. Chips and small buttons are 32px, which is our rule but below theirs (open, U1) | TAP-01 |
| [Google's page stability score](https://web.dev/articles/cls) | 0.1 or less, so nothing jumps as it loads | Under 0.1 on the three heaviest pages. Trades was 0.12 | USE-07 |
| Nielsen's ten usability rules | See below | | |
| Our own `design-system.md` | Six text sizes, colour by meaning, no sideways scrolling | Passes | READ-02, FIT-01 |

Automated accessibility checks find the measurable faults only. Nobody has tried the site with a real screen reader yet (open, U5).

## Nielsen's ten rules, page by page

| Rule | Verdict | Why |
|---|---|---|
| Show what's going on | Good now | Live, Finished, Not updating. Each player's state is a shape and a colour, not just small print. Loading and old data say so |
| Speak people's language | Good | Plain words, no error codes (DOWN-04). GC, DC and YC on lineups are short for space, and tapping a player spells them out |
| Let people back out | Good now | Back closes menu, search and share. Back from a player returns to the same spot |
| Be consistent | Fixed | "Lineups" was spelled two ways. The site and the share pictures now use the same header, states and score style |
| Prevent mistakes | Good | The trade checker refuses uneven positions and drops repeats |
| Show it, don't make people remember | Good | Every set of state colours has a key beside it |
| Shortcuts for regulars | Good | Your team, view, week and filters are remembered, and most are in the link |
| Keep it simple | Better | Live lost three lines of instructions. Jump buttons are one row, not three. Stats > Scoring still starts low on the page (open, U2) |
| Help people recover | Good | Every failure says what's missing, and keeps the rest |
| Help where it's needed | Good | One line at most, and the rest behind "How this works" |

## Against other live score apps

From two published design critiques, of [Sofascore (2026)](https://ixd.prattsi.org/2026/09/design-critique-sofascore-ios-app/) and [FotMob (2021)](https://ixd.prattsi.org/2021/09/design-critique-fotmob-android-app/). I couldn't use the apps themselves, so this is limited to what those cover.

| What they say | Us |
|---|---|
| Sofascore's icons with no labels are hard for new people | Every tab and menu item has a word |
| Sofascore's first screen has no clear order | Live opens on your own match, then the rest |
| FotMob's cut-off text at the edge is a good hint that a row scrolls | Same idea: section chips and tables run off the edge and fade |
| FotMob's settings are hard to find across two menus | One menu, listing every page with a line on what it's for |
| FotMob briefly highlights what you tap | We don't (open, U3) |

## Found and fixed

| | Found | Fixed by |
|---|---|---|
| 1 | Playing, played, to play and didn't play all looked alike in lineups | The same boxes as the share pictures, and a red tint on anyone playing now. (First tried by grouping players by state. That lost the two teams, so they went back to keeper to forwards) |
| 2 | The site looked plainer than its own share pictures | Same logo, header, coloured line, headings and score style. The side behind goes grey |
| 3 | Small white-on-red and green-on-white words were too faint | Darker fills, and separate colours for words |
| 4 | Your match and the page's point were under lines of instructions | Hints cut, and a labelled Lineups button says what tapping does |
| 5 | The chosen section could sit half hidden under the fade | It now moves to the middle |
| 6 | Opening a row in Positions showed coloured boxes with no key | Key added |
| 7 | At 320px wide, matches ran underneath the points | More room for the words |
| 8 | Empty table headings on Bonus before there are scores | Says so instead |
| 9 | Trades jumped down as it loaded | The jump buttons are there from the start |
| 10 | Share buttons touched the table under them | Space added |

## Still open

Smallest first. None of them stops anyone using the site.

- **U1.** Chips and small buttons are 32px tall, and Apple suggests 44. Making them all taller costs height on every page, so it's a trade to decide on rather than a fix.
- **U2.** Stats > Scoring, League > Odds and Moves > Trades start with a jump row and a Share row before the first number.
- **U3.** No brief highlight when you tap a card or row.
- **U4.** On a computer the site is one phone-width column. It works, but wastes the space.
- **U5.** Not tried with VoiceOver or on real phones (see "By hand" in `test-cases.md`).
- **U6.** An open match is long on a phone: about 15 rows a side pushes the other matches well down.
