# 03. Architecture: static Netlify site, Netlify Functions, Supabase Auth

```
 Phone / browser (PWA)
   │  HTML, CSS, vanilla JS modules, service worker (offline shell + last stock data)
   │  public pages: index, stock, market, how-it-works, resources  ── no account needed
   │
   ├── GET  /api/stock/:symbol      ─┐
   ├── GET  /api/search?q=          │  Netlify Functions (Node 20+, ESM)
   ├── GET  /api/market             │  - add FINNHUB_API_KEY server-side
   │                                 │  - cache in Netlify Blobs (TTL per endpoint)
   │                                 └─►  Finnhub REST API  (finnhub.io/api/v1)
   │
   ├── GET  /api/config             ──   returns SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY (public values only)
   │
   │   login.html + js/auth.mjs (supabase-js as an ES module, URL + publishable key only)
   ├── sign up / log in / log out / forgot password / Continue with Google
   │        └──────────────────────────────►  Supabase Auth  ──►  Google OAuth (provider "google")
   │                                           │  issues access token (JWT) + refresh token
   │                                           ▼
   │                                         Supabase Postgres: public.profiles (id → auth.users, role)
   │                                           ▲  RLS: select own row only; no insert/update/delete policy
   │                                           │
   ├── GET  /api/agents             ─┐  Authorization: Bearer <Supabase access token>
   ├── POST /api/agents/chat        │  lib/auth.mjs on EVERY request:
   ├── POST /api/agents/approve     │    1. verify token with Supabase Auth  ──────────┘ (401 if bad)
   │                                 │    2. read role from public.profiles with the user's own token
   │                                 │       under RLS (403 unless role = 'super_admin')
   │                                 │  ─►  Claude Messages API (ANTHROPIC_API_KEY)
   │                                 │  ─►  GitHub REST API (GITHUB_TOKEN, one repo)
   │                                 └─    commit to main ─► Netlify auto-redeploy
```

## Data flow: signing in and calling an agent
1. `login.html` loads `js/auth.mjs`, which fetches `GET /api/config` and creates the supabase-js client with **only** the project URL and the publishable key (`sb_publishable_...`). supabase-js is loaded as an ES module (no build step); see decision list in the build plan for esm.sh vs a vendored copy.
2. The user signs up or logs in with email + password, or presses **Continue with Google** (`signInWithOAuth` with provider `google`). Supabase Auth redirects back to the site (allowed redirect URLs are configured in the Supabase dashboard; see `docs/build-plan.md`). Forgot password sends a recovery email whose link lands on `login.html`, where the user sets a new password.
3. On sign-up a `security definer` trigger on `auth.users` creates the `public.profiles` row with `role = 'user'` (knowledge/security-engineer/docs/supabase-roles.md). The browser never inserts a profile.
4. `agents.html` reads the current session from supabase-js and sends `Authorization: Bearer <access_token>` on every `/api/agents/*` call. If there is no session it links to `login.html`; if the API says 403 it shows "This page is for the site owner". Hiding the page is convenience only; the function check is the security.
5. Each `/api/agents/*` function calls `requireSuperAdmin(req)` from `netlify/functions/lib/auth.mjs` **before doing anything else**:
   - no `Authorization: Bearer` header, or Supabase Auth rejects the token (`supabase.auth.getUser(token)`, docs/04) → **401**;
   - then it reads `role` from `public.profiles` for that user id, making the request **with the user's own access token and the publishable key**, so RLS ("select own row") applies. No row, an error, or any role other than `super_admin` → **403**. Supabase unreachable → **503** `auth_unavailable`. It **fails closed** on every unexpected outcome.
   - `role` is never read from `user_metadata` or from any JWT claim the user can influence (Supabase docs, quoted in docs/04 rule 2).
6. Only after that does the function check the kill switch, the rate limit and the input, and call Claude or GitHub.

Because the function acts **as the user** under RLS, **no Supabase secret key (`sb_secret_...`) or service-role key exists anywhere**: not in Netlify, not in the repo, not in the browser (decision D10).

## Folders
```
public/                 static site (publish dir)
  index.html            watchlist (no account)
  stock.html            stock detail (no account)
  market.html           market status + news (no account)
  login.html            sign up, log in, log out, forgot/reset password, Continue with Google
  agents.html           Agent Console (super_admin only; data comes from gated /api/agents)
  how-it-works.html, resources.html, offline.html
  js/auth.mjs           supabase-js client, session helpers, authFetch() adding the Bearer token
  css/, js/, icons/, manifest.webmanifest, sw.js, _headers
netlify/functions/      stock.mjs, search.mjs, market.mjs, config.mjs, agents-*.mjs
  lib/auth.mjs          requireSuperAdmin(req): verify token, read role under RLS, fail closed
src/shared/score.mjs    the mood score (pure function, shared by tests)
supabase/
  migrations/<timestamp>_profiles.sql   profiles table, role check, trigger, RLS policies
  manual/promote-super-admin.sql        run once by the owner in the SQL editor (never by an agent)
tests/                  unit (node:test) + e2e (Playwright)
netlify.toml
```
`supabase/**` is outside the agent commit allow-list (docs/04 rule 4), so the Agent Console can never change the schema, the policies or the promotion script.

**Config delivery:** `GET /api/config` (function `config.mjs`) rather than a committed `public/config.json`: the values come from Netlify env vars (one source of truth, change projects without a commit), and the function refuses to answer (500 `misconfigured`) if the configured key starts with `sb_secret_`. Response is cacheable (`Cache-Control: public, max-age=300`). Only `login.html` and `agents.html` call it, so stock pages cost nothing extra.

## Environment variables
Full table with secret flags: docs/04-agent-console-and-security.md.

| Name | Secret? | Used by |
|---|---|---|
| `FINNHUB_API_KEY` | yes | stock, search, market |
| `ANTHROPIC_API_KEY` | yes | agents-chat |
| `GITHUB_TOKEN` | yes | agents-approve |
| `GITHUB_REPO` | no | agents-approve |
| `SUPABASE_URL` | no | config (served to browser), lib/auth.mjs |
| `SUPABASE_PUBLISHABLE_KEY` | no | config (served to browser), lib/auth.mjs |
| `AGENTS_ENABLED` | no | agents-chat, agents-approve |
| Supabase secret / service-role key | **not used** | must never be added (D10) |

## Service worker and auth
- The service worker never caches `/api/agents/*`, `/api/config` or `login.html`/`agents.html` responses that carry user data, and never intercepts requests to the Supabase origin (cross-origin, network only).
- Stock data stays cacheable for offline use; nothing about auth is needed offline.

## Why this shape
- **No build step** for the front end: plain ES modules keep the project understandable and fast to deploy.
- **The function layer is the only place secrets exist.** The browser never sees `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY` or `GITHUB_TOKEN`; the Supabase values it does see are public by design.
- **Supabase only for identity and one table.** No other database; stock data and rate-limit counters stay in Netlify Blobs.
- **Caching in Netlify Blobs** (`@netlify/blobs`: `getStore('finnhub-cache')`, `store.get`, `store.setJSON`) keeps us far below Finnhub's free-plan per-minute limit, and holds the agent rate-limit counters (decision D8).
- **Function signature** (modern Netlify Functions): `export default async (req, context) => new Response(...)`, with `export const config = { path: '/api/stock/:symbol' }`. Read env with `Netlify.env.get('NAME')` (or `process.env.NAME`). Confirm against docs.netlify.com before building (blocked during research).
- **CSP** (knowledge/security-engineer/docs/headers-and-csp.md) already allows `script-src https://esm.sh` and `connect-src https://<project>.supabase.co`. Google sign-in is a full-page redirect, so it needs no CSP entry.

## Time limits
The Netlify CLI source sets `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` and `BACKGROUND_FUNCTION_TIMEOUT = 900` seconds. Production limits for synchronous functions may differ by plan; the step-by-step guide this project follows reports 60 seconds. Design for **under 25 seconds per request**: Finnhub calls have a 10-second timeout (the official client's `DEFAULT_TIMEOUT = 10`), agent calls use bounded `max_tokens`, and the two Supabase calls in `lib/auth.mjs` (verify token, read role) get a 5-second timeout each, so auth costs at most 10 s of the budget.

## To verify before building (not in our knowledge folders)
The knowledge folders cover the `user_metadata` warning, the profiles trigger and RLS (knowledge/security-engineer/docs/supabase-roles.md) but **not** the supabase-js auth API details. The supabase-auth-engineer (Sol) must confirm against supabase.com/docs before coding: the exact client calls for sign-up, password reset and the recovery event; the OAuth flow type (PKCE recommended); how to pass the user's access token on a PostgREST query with a publishable key; the current supabase-js version to pin; free-plan email sending limits and project pausing.
