# Expected points (League > Luck, second layer)

Owner's request (14 Dec 2026): a second layer of luck based on expected points.

## Where the numbers come from

FPL doesn't publish expected points for past gameweeks. Its `ep_this` / `ep_next` (bootstrap-static) are only forecasts for the current and next gameweek. It does publish, per player per gameweek, `expected_goals`, `expected_assists` and `expected_goals_conceded` (Draft `event/{n}/live` stats). The owner chose to build expected points from those.

`/api/points/{n}` (worker `servePoints`, cache key `points2`) carries `played`: `[minutes, xG, xA, xGC]` for everyone who played, plus `teams`, the clubs that had a match.

## The model (`shared/expected.ts`)

A player's expected points = his real points, with four actions swapped for their expected versions:

- goals: xG × goal points for his position (10/6/5/4)
- assists: xA × 3
- clean sheet (60+ minutes): chance of conceding none, e^(−xGC), × clean sheet points (4/4/1/0)
- goals conceded (GK, DEF): −1 × the expected number of pairs conceded, with goals conceded ~ Poisson(xGC)

Minutes, cards, saves, bonus, defensive contributions, penalties and own goals count as they happened. Double gameweeks use the summed xG/xGC, which slightly undercounts clean sheet chances; they're rare.

Rules are in `XPTS_RULES`; `scripts/regression.ts` checks them against FPL's `settings.scoring` and that the whole league's expected points land within 5% of real (14 Dec: 13,639 v 13,630).

## The table

`expectedLuck` replays every finished head to head on expected scores of the XI that counted (draw when both round to the same number). Luck = real league points − expected. "Scored" = points for − expected for (players beating their numbers); "Against" = the same for opponents. It follows the Luck page's range picker.
