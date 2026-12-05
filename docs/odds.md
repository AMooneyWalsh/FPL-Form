# Season odds (League > Odds, `shared/odds.ts`)

Plays the rest of the season 10,000 times in the browser and counts finishes.

- **Weekly score per manager:** a normal curve around their expected score.
  - Expected score = their real average, pulled towards the league average as if they had 6 extra average weeks, blended with squad strength.
  - Squad strength (`squadStrength`): best valid XI from their current squad on points per game (steadied: pulled towards 2 a game as if each player had 3 extra typical games, so a single big cameo doesn't count as form; `steadyPointsPerGame`), scaled by chance of playing, injured/suspended = 0. Its weight is 8/(played+8), never below 30%.
  - Spread = the league-wide standard deviation of weekly scores.
  - Each run also nudges every manager's level by a random amount (uncertainty from few results, plus 3 pts/week of drift for trades and injuries). Without this one manager was 63% for the title after GW5, far too sure.
- **Table:** 3 for a win, 1 for a draw, ties on points scored, then a coin toss.
- **Forfeits** (2026/27): places 1-3 and 11-14; the lowest score each gameweek does a selfie every day that week (changed in Dec 2026 from lowest season total; ties: everyone tied). The page shows who did it last, a running count (`lowestEachWeek`) and the odds for the next gameweek to play (`selfieNext`). Plus the two *different* managers with the lowest single-gameweek scores of the season (cooking).
- **Immunity:** whoever is 1st in the main-game league `CLASSIC_LEAGUE_ID` (2757, "David Luiz Fan Club") via `/api/classic`, matched by full name.
- An in-progress gameweek is simulated from scratch (live points are ignored).
- Seeded, so the same data gives the same numbers.

## Season tracker (`shared/tracker.ts`, `app/src/SeasonTracker.tsx`)

Inspired by manurelegation.com, which plots Man United's points against bands drawn from 31 real Premier League seasons. We only have one season, so we make the history up, using the same model as the odds:

- `managerLevels` (in `odds.ts`) is the one place each manager's expected weekly score (form + squad strength) and uncertainty are worked out. Both `seasonOdds` and `pointsHistory` use it.
- `pointsHistory` replays this season from GW1, 6,000 times, on our real fixture list, each manager at their own level. It records every manager's league points after every gameweek and whether that run ended top three (prize) or bottom four (forfeit).
- Five bands per manager, from four lines (`BandLines`), with 10% (`UNLIKELY`) and 90% (`LIKELY`) as the cut-offs at both ends:
  - **Prizes**: from `prizeFrom` up, top three over 90%.
  - **Prize race**: from `raceFrom`, top three at least 10%.
  - **Mid table**: under 10% for both.
  - **Danger**: below `clearFrom`, bottom four at least 10%.
  - **Forfeit zone**: up to `forfeitUpTo`, bottom four over 90%.
- Each line is found by walking totals from its end until one fails, so "30+" means every total from 30 up passed. A manager's own seasons are used where there are at least 30 on that total, else every manager's (strong sides rarely sit on low totals). Before the Prizes and Mid table lines can be judged, they start at 3 × gameweek + 1, just above the most points possible (like a relegation chart's safe line from game 1). Then `smooth` fills gaps, averages neighbouring weeks and stops lines dropping.
- Early season the prize race and danger overlap; the chart splits the overlap halfway (`edgesAt`) and mid table disappears.
- The panel shows the normal Top 3 and Bottom 4 odds as they stood after the chosen week (`asOf` + `seasonOdds`, today's squads). The tag uses the same 10% / 90% lines on those odds (likelier end wins when both are live), so tag, panel and strip agree.
- Panel layout (Dec 2026, owner asked for the figures to be clearly different at a glance): **Season odds** (highlighted block, "the ones to go by"), then **In {name}'s spot**, both drawn with the same `OutcomeBar` (green top 3 / grey mid table / red bottom 4), then **Points targets** as coloured tags matching the chart bands. The strip shows points, place, per GW and last five, so the odds appear in one place only.
- "In {name}'s spot" is the manager's exact spot: of their made-up seasons on exactly this many points after this week, the share that finished top three, mid table and bottom four (`at`, falling back to every manager's seasons via `atLeague` when they have fewer than `enough`). These can differ from the odds, which also know everyone else's current points.
- Defaults to your team, else whoever's bottom.
