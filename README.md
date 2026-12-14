# Market Mood

Market Mood is an installable web app (PWA) on Netlify. Pick a stock and see **today's 0 to 100 mood score** with plain-English reasons, plus a market view (open or closed, market news). Data comes from the [Finnhub API](https://finnhub.io/docs/api) through Netlify Functions, so no key ever reaches the browser. For information only; not financial advice.

It also has an **Agent Console** (`/agents.html`) for the site owner: chat with the 14 expert agents in `.claude/agents/`, see their proposed code changes as a diff, and commit them to GitHub only when you click **Approve**. It is protected by Supabase login (email and password, or Continue with Google) and only the `super_admin` role can use it.

More detail: [docs/README.md](docs/README.md) (start here), [docs/decisions.md](docs/decisions.md), [docs/04-agent-console-and-security.md](docs/04-agent-console-and-security.md), [docs/build-plan.md](docs/build-plan.md) (owner checklist).

## Pages

| Page | What it does |
|---|---|
| `index.html` | Watchlist and stock search (saved in your browser only) |
| `stock.html?symbol=AAPL` | Today's mood score, reasons, price, analysts, news |
| `market.html` | Is the US market open, and market news |
| `how-it-works.html` | How the score is made, in plain English |
| `resources.html` | Every link the project relies on (official docs, the GitHub repo, the Netlify MCP API guide) |
| `login.html` | Sign in, sign up, forgot password, Continue with Google |
| `agents.html` | Agent Console (super admin only) |
| `offline.html` | Shown by the service worker when you are offline |

## Run it locally

Needs Node 20 or newer.

```sh
npm ci
MM_ALLOW_PLACEHOLDER=1 npm run build   # checks public/_headers, then bundles the agent list
npm test                               # unit and function tests
MM_ALLOW_PLACEHOLDER=1 npm run e2e     # real-browser tests (Playwright, desktop + iPhone + Pixel)
```

Then start a local server on http://localhost:8888 in one of two ways. Set the environment variables in your shell for that one command; **never write them into a file in the repo**.

1. **Netlify CLI** (closest to production): `npx netlify-cli dev`. Link the site first (`npx netlify-cli link`) and it loads the same environment variables you set in Netlify.
2. **Fallback without the Netlify CLI**: `npm run serve`. It serves `public/` and runs the real functions from `netlify/functions/`, reading environment variables from your shell. Netlify Blobs is replaced by memory, so caches and rate limits reset when you stop it. Without `FINNHUB_API_KEY` the pages load and `/api/stock`, `/api/search` and `/api/market` answer `500 {"error":"misconfigured"}`.

Quick check: `http://localhost:8888/api/config` answers `{"supabaseUrl":"…","supabasePublishableKey":"sb_publishable_…"}`, and `http://localhost:8888/api/agents` answers `401` when you are not signed in.

## Environment variables

Set these in Netlify: **Site configuration → Environment variables**. They never go in the repository, a prompt, a test or a log. After adding or changing one, **trigger a new deploy** so the functions pick it up.

| Name | Secret? | Used by | Value |
|---|---|---|---|
| `FINNHUB_API_KEY` | **Yes** (mark "Contains secret values") | stock, search, market | Your Finnhub API key |
| `ANTHROPIC_API_KEY` | **Yes** | agents-chat | Your Claude API key |
| `GITHUB_TOKEN` | **Yes** | agents-chat (diff), agents-approve (commit) | Fine-grained personal access token: this repository only, **Contents: read and write**, with an expiry (D6) |
| `GITHUB_REPO` | No | agents-chat, agents-approve | `owner/repo`, here `madmax1999pesci-sudo/FINALPROJECT` |
| `SUPABASE_URL` | No | config, agent auth | `https://<project-ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | No | config, agent auth | The **publishable** key, starting with `sb_publishable_`. Never the secret key (`sb_secret_…`) or a legacy `service_role` key; the app refuses those. |
| `AGENTS_ENABLED` | No | all `/api/agents*` routes | Kill switch. Agents work **only** when this is exactly `true`; anything else (or unset) turns them off (D17). |
| `MM_ALLOW_PLACEHOLDER` | No | build only | **Temporary.** `1` lets the build pass while `public/_headers` still has the placeholder (see below). Remove it once the real project ref is in. |

There is no Supabase secret key anywhere in this project (D10).

## Deploy to Netlify

1. In Netlify: **Add new site → Import an existing project → GitHub**, pick this repository, branch `main`. The settings come from `netlify.toml` (build command `npm run build`, publish directory `public`, functions in `netlify/functions`).
2. Add the environment variables above.
3. Put your Supabase project ref into `public/_headers` (next section), commit, and push to `main`. Every push to `main` redeploys (D4).
4. Do the Supabase and Google setup below, then promote yourself to super admin.

### "The build stopped on purpose" (the deploy blocker)

`npm run build` first runs `scripts/check-headers.mjs`. It **stops the build** while `public/_headers` still contains the placeholder `SUPABASE_PROJECT_REF`, because the security policy (CSP) only allows the browser to talk to your Supabase project, and with the placeholder login and agents cannot work. The log says `BUILD STOPPED ON PURPOSE: public/_headers still contains SUPABASE_PROJECT_REF`. Two ways forward:

1. **Fix it (recommended).** In `public/_headers`, in the `connect-src` part of the `Content-Security-Policy` line, replace `SUPABASE_PROJECT_REF` with your project ref: the part before `.supabase.co` in your Supabase Project URL. Example: `https://abcdefghijklmnop.supabase.co` → `connect-src 'self' https://abcdefghijklmnop.supabase.co`. Commit and push. The ref is not a secret.
2. **Deploy now, fix later.** In Netlify, add the environment variable `MM_ALLOW_PLACEHOLDER` with the value `1` and redeploy. The **stock pages work** (watchlist, stock, market, how it works, resources); **login and the Agent Console do not**, because the browser is not allowed to reach Supabase. Remove the variable as soon as you have done option 1.

### Supabase (login and roles)

Full steps with reasons: [docs/build-plan.md](docs/build-plan.md), "Owner's manual setup checklist".

1. Create a Supabase project (free plan). Copy the **Project URL** and the **publishable key** into the Netlify variables above.
2. SQL editor: run `supabase/migrations/20261214000000_profiles.sql`. It creates `public.profiles` with `role` (`user` by default), a trigger that adds a row for each new account, and row-level security that lets people read only their own row and change nothing.
3. Authentication → Providers → Email: on, with **Confirm email** on.
4. Authentication → URL Configuration: Site URL `https://<your-site>.netlify.app`; Redirect URLs exactly `https://<your-site>.netlify.app/login.html` (and `http://localhost:8888/**` for local work). No wildcards in the host part.

### Continue with Google

1. Google Cloud Console: create a project, set the OAuth consent screen to **External** and leave it in **Testing** with only your own Google address as a test user (D12).
2. Create an **OAuth client ID** of type *Web application*. Its authorized redirect URI is the callback URL shown on Supabase's Google provider page (on your `<project-ref>.supabase.co` domain).
3. Paste the Google client ID and client secret into Supabase → Authentication → Providers → Google, and enable it. The Google client secret lives only in Supabase.

### Make yourself the super admin

1. On the deployed site open `login.html` and sign up (confirm your email) or use Continue with Google.
2. In the Supabase SQL editor, open `supabase/manual/promote-super-admin.sql`, put your own email where it says so, and run the steps in order. Exactly one row should show `super_admin` (D11). No screen, API or agent can change roles.
3. Then turn off new sign-ups in Supabase Authentication settings (D13).
4. Check: signed out, `agents.html` asks you to sign in; signed in as you, the agent list loads; `/agents.json` answers 404.

## Every release

- **Bump `CACHE_VERSION`** in `public/sw.js` when you change any page, script, style or icon. The service worker does not skip waiting (D21), so without a new version installed apps keep the old files.
- Run `npm test` and `MM_ALLOW_PLACEHOLDER=1 npm run e2e` before pushing.

## Security in one paragraph

Keys live only in Netlify environment variables and are used only inside Netlify Functions. Every `/api/agents*` call checks your Supabase session and your `super_admin` role on the server and fails closed. Agents can only *propose* changes; the server stores each proposal, and Approve commits exactly that stored, hashed proposal and only to allowed folders (never `netlify.toml`, `package*.json`, `supabase/`, `public/_headers`, `public/_redirects`, `public/vendor/`, `.claude/settings*.json` or `.env*`). Details: [docs/04-agent-console-and-security.md](docs/04-agent-console-and-security.md).
