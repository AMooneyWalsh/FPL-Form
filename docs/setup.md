# Setup and running

## For the owner: putting the site online (one time, ~10 minutes)

1. Go to https://dash.cloudflare.com/sign-up and create a free account.
2. In the Cloudflare dashboard, open **Workers & Pages** in the left menu.
3. Click **Create**, then **Import a repository** (it may say "Connect to Git").
4. Click **Connect GitHub**, sign in, and allow access to the **FPL-Form** repository.
5. Pick **FPL-Form**. When it asks for settings:
   - Project name: `drafty-in-here`
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Leave everything else as it is.
6. Click **Deploy**. After a minute or two it shows a link ending in `.workers.dev`. That's the site.
7. Send Claude the link.

From then on, every change merged into `main` goes live on its own.

## For Claude: developing

- `npm install`, then `npm run check` runs typecheck, tests, the test-case list and build. `npm run browser` runs the site in a real browser (`docs/test-cases.md`). CI runs both.
- `npm run dev` runs Vite on 5173 and proxies `/api` to `wrangler dev` on 8787 (run `npx wrangler dev` alongside).
- In the Claude cloud sandbox `wrangler dev` used to get 403 from FPL; on 15 Dec 2026 it worked. `npx wrangler dev --test-scheduled` plus `curl localhost:8787/__scheduled` runs the archive job against a local D1 (add a `d1_databases` entry with any id in a copy of the config).
- Refresh fixtures with curl from `https://draft.premierleague.com/api/...` (works through the sandbox proxy). `fixtures/fpl-fixtures.json` comes from the main game instead: `https://fantasy.premierleague.com/api/fixtures/?future=1`.
- Settings: `LEAGUE_ID`, `DEFAULT_ENTRY_ID` and `SEASON` in `wrangler.jsonc`. Change `LEAGUE_ID` and `SEASON` each August.
- Season archive: a D1 database (`drafty-our-league`) bound as `DB`; the every-league data is `drafty-archive`, bound as `WORLD`. See `docs/archive.md`.
- Cloudflare API access (from 15 Dec 2026): the owner made a token ("Claude - drafty in here": D1 edit, Workers Scripts edit, Workers edit, Workers Observability read, their account only, no expiry) and saved it as a network secret for `api.cloudflare.com` on the Claude cloud environment. The proxy adds it to every request, so plain `curl https://api.cloudflare.com/client/v4/...` works with no header. For `wrangler`, set `CLOUDFLARE_API_TOKEN=proxy-injected` (the proxy swaps in the real one). Query the archive with `POST /accounts/{account}/d1/database/{id from wrangler.jsonc}/query` and `{"sql": "..."}`. It can't touch DNS, the domain or billing. The owner can delete it in Cloudflare, Profile, API Tokens.
- Optional KV "last good" store: create a KV namespace (Cloudflare dashboard, Storage & Databases, KV) and add it to `wrangler.jsonc` as `"kv_namespaces": [{ "binding": "LAST_GOOD", "id": "<namespace id>" }]`. Don't rely on Wrangler's auto-provisioning (no id): it failed the Workers Builds preview build on PR #2. Without it the site still works, it just can't show saved data in a brand new Worker instance while FPL is down.

## Layout

```
app/        React site (Vite root; the old site still owns the root index.html)
worker/     Cloudflare Worker: /api/* routes, caching, fallbacks
shared/     Types and league maths, used by both, unit tested
fixtures/   Real FPL responses for league 634 (GW5) used by tests
docs/
```
