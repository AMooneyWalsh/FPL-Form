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

Inspired by manurelegation.com, which plots Man United's points against bands drawn from 31 real Premier League seasons. We only have one season, so we make the history up:

- `pointsHistory` plays the whole season from GW1, 4,000 times, on our real fixture list. Each run gives every manager a random level (spread like the real league's averages, after taking out weekly luck, never under 4 pts) and rolls weekly scores around it with the league's real spread. Table and tie-breaks as above, bottom 4 = forfeit.
- It records every manager's league points after every gameweek and whether that season ended in the bottom four, so `at(gw, pts)` answers "of managers on 18 after GW12, how many ended bottom four?".
- Bands per gameweek: **Safe** from the lowest total where under 10% (`SAFE`) went down, counting only totals seen often enough; **Forfeit zone** up to the highest total where over 90% (`DOOMED`) did; **Danger** in between.
- The page shows the strip (points, per GW, last five, the main model's Bottom 4 odds), the chart with everyone's lines, and a panel you step through by gameweek. Defaults to your team, else whoever's bottom.
- The tracker's % only knows points. The Bottom 4 odds also know fixtures left and squad strength, so they can differ (Peter on 27 pts after GW12: 1% vs 20%).
