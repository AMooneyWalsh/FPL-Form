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
