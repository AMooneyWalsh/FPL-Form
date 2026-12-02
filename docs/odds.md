# Season odds (League > Odds, `shared/odds.ts`)

Plays the rest of the season 10,000 times in the browser and counts finishes.

- **Weekly score per manager:** a normal curve around their expected score.
  - Expected score = their real average, pulled towards the league average as if they had 6 extra average weeks, blended with squad strength.
  - Squad strength (`squadStrength`): best valid XI from their current squad on points per game (steadied: pulled towards 2 a game as if each player had 3 extra typical games, so a single big cameo doesn't count as form; `steadyPointsPerGame`), scaled by chance of playing, injured/suspended = 0. Its weight is 8/(played+8), never below 30%.
  - Spread = the league-wide standard deviation of weekly scores.
  - Each run also nudges every manager's level by a random amount (uncertainty from few results, plus 3 pts/week of drift for trades and injuries). Without this one manager was 63% for the title after GW5, far too sure.
- **Table:** 3 for a win, 1 for a draw, ties on points scored, then a coin toss.
- **Forfeits** (2026/27): places 1-3 and 11-14; lowest total points (selfies); the two *different* managers with the lowest single-gameweek scores of the season (cooking).
- **Immunity:** whoever is 1st in the main-game league `CLASSIC_LEAGUE_ID` (2757, "David Luiz Fan Club") via `/api/classic`, matched by full name.
- An in-progress gameweek is simulated from scratch (live points are ignored).
- Seeded, so the same data gives the same numbers.

## Forfeit tracker (`shared/tracker.ts`, `app/src/ForfeitTracker.tsx`)

Inspired by manurelegation.com, which plots Man United's points against bands drawn from 31 real Premier League seasons. We only have one season, so we make the history up, using the same model as the odds:

- `managerLevels` (in `odds.ts`) is the one place each manager's expected weekly score (form + squad strength) and uncertainty are worked out. Both `seasonOdds` and `pointsHistory` use it.
- `pointsHistory` replays this season from GW1, 6,000 times, on our real fixture list, each manager at their own level (drawn fresh each run with the same uncertainty as the odds). It records every manager's league points after every gameweek and whether that run ended bottom four.
- Bands are **per manager**: Safe from the lowest total where under 10% (`SAFE`) of their runs ended bottom four, Forfeit zone up to the highest where over 90% (`DOOMED`) did, Danger in between. Lines are averaged with neighbouring weeks and never drop (`smooth`). A weak squad needs more points to be safe.
- The panel's percentage is the normal Bottom 4 odds, worked out as things stood after the chosen week (`asOf` + `seasonOdds`, 4,000 runs, today's squads since old ones aren't kept). The Safe/Danger/Forfeit tag uses the same 10% / 90% lines on that percentage, so tag, panel and the strip always agree.
- Defaults to your team, else whoever's bottom.
