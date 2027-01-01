# Saved predictions (expected v actual)

Live and past matches show expected points (xP) next to real ones. FPL changes form, averages and injury news as soon as games are played, so what each prediction was made from is frozen just before the deadline.

- `worker/predictions.ts` runs on its own timer (`5-55/10 * * * *`). In the six hours up to a deadline (always 90 minutes before the first kick-off) each run saves half: our players (form, points per game, chance of playing), then FPL's forecast, turn about. Each save replaces the last, so the latest before the deadline stays.
- Database: D1 `drafty-predictions`, binding `PREDICTIONS`, one table `predictions` (season, event, part, saved_at, rebuilt, data). About 20 KB a gameweek. Separate from `drafty-archive` so that filling up can't stop it.
- `/api/prediction/{n}` serves it (404 if nothing was saved). Recent minutes and fixture difficulty come from `/api/outlook/{n}`, as finished gameweeks don't change.
- `atDeadline` in `shared/predict.ts` swaps the saved numbers in, then the normal prediction code runs on them. Once a deadline passes, the site's prediction uses the saved copy too, so the number doesn't change at kick-off.
- No saved copy: the match opens to the plain live line-ups, as before.

## Gameweeks before this existed

Gameweeks 4 to 18 were filled in on 1 Jan 2027. 16 is the real copy from the archive, and 19 is a copy taken between its deadline and first kick-off. The rest (`rebuilt` = 1) were worked out using only earlier gameweeks' results: form is points over the club's matches in the 30 days before the deadline, the average is per match played, FPL's forecast is form x chance of playing. Checked against the real gameweek 16: form and average matched for all 467 players, but 11 differed on whether they were out, because FPL keeps no history of injury news. Only news FPL had already published by each deadline was used. Gameweeks 1 to 3 have none: too few results to go on.
