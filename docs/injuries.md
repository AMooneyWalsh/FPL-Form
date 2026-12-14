# Injury impact (League > Injuries)

Owner's request (14 Dec 2026); they chose both views.

## Right now (`injuriesNow`, `shared/injuries.ts`)

FPL's current flags on each manager's squad (`/api/players` status and chance of playing, `/api/ownership`). Each flagged player counts points per game × chance he misses the next match (out/suspended/unavailable = 1, doubtful with no % = 0.5). Pts/wk is the sum.

## Season so far (`missedGames`)

FPL keeps no history of injury news, so a missed game is a regular (minutes in at least 2 of his club's previous 3 matches) in someone's squad (XI or bench) who got no minutes while his club played. It counts injuries, bans and droppings alike, and says so on the page. Points lost = his average over his last 3 appearances. Only finished gameweeks count, or everyone yet to play in the current one would look absent. Needs `played` and `teams` from `/api/points/{n}`.
