# 03. Architecture: static Netlify site, Netlify Functions, Supabase Auth

Owner: software-architect (Rowan). Security source of truth: docs/04-agent-console-and-security.md (Vera). If this file and docs/04 ever disagree on a status code, body or check, docs/04 wins and this file is the bug. JSON bodies: knowledge/software-architect/examples/api-contracts.md.

```
 Phone / browser (PWA)
   │  HTML, CSS, vanilla JS modules, service worker (offline shell + last stock data)
   │  public pages: index, stock, market, how-it-works, resources  ── no account needed
   │  untrusted text (news, agent replies, diffs) is rendered with textContent, never innerHTML
   │
   ├── GET  /api/stock/:symbol      ─┐
   ├── GET  /api/search?q=          │  Netlify Functions (Node 20+, ESM)
   ├── GET  /api/market             │  - add FINNHUB_API_KEY server-side
   │                                 │  - cache in Netlify Blobs (TTL per endpoint)
   │                                 └─►  Finnhub REST API  (finnhub.io/api/v1)
   │
   ├── GET  /api/config             ──   returns SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY
   │                                      only if the key starts with sb_publishable_ (else 500 misconfigured)
   │
   │   login.html + js/auth.mjs (supabase-js ES module, URL + publishable key only, flowType 'pkce')
   ├── sign up / log in / log out / forgot password / Continue with Google
   │        └──────────────────────────────►  Supabase Auth  ──►  Google OAuth (provider "google")
   │                                           │  issues access token (JWT) + refresh token
   │                                           ▼
   │                                         Supabase Postgres: public.profiles (id → auth.users, role)
   │                                           ▲  RLS: select own row only; authenticated has select grant only
   │                                           │
   ├── GET  /api/agents             ─┐  Authorization: Bearer <Supabase access token>
   ├── POST /api/agents/chat        │  lib/auth.mjs requireSuperAdmin() FIRST on every request
   ├── POST /api/agents/approve     │    (fail-closed table below: 401 / 403 / 503)
   │                                 │  list  ◄─ generated agent list bundled with the function (not in public/)
   │                                 │  chat  ─►  Claude Messages API (ANTHROPIC_API_KEY)
   │                                 │        ─►  stores proposal in Netlify Blobs (id + SHA-256 of files)
   │                                 │  approve {proposalId} ◄─ loads that stored proposal, re-validates
   │                                 │        ─►  GitHub REST API (GITHUB_TOKEN, one repo)
   │                                 └─    commit to main ─► Netlify auto-redeploy ─► proposal deleted
```

## Data flow: signing in and calling an agent
1. `login.html` loads `js/auth.mjs`, which fetches `GET /api/config` and creates the browser client with **only** the project URL and the publishable key, and PKCE:
   ```js
   createClient(supabaseUrl, supabasePublishableKey, { auth: { flowType: 'pkce' } })
   ```
   supabase-js 2.x defaults to `flowType: 'implicit'` (docs/04, citing auth-js 2.120.0 `GoTrueClient.js` `DEFAULT_OPTIONS`); PKCE keeps tokens out of the URL fragment. Where the module is loaded from is decision **D14** (vendored `public/vendor/` vs pinned esm.sh; proposed, owner decides).
2. The user signs up or logs in with email + password, or presses **Continue with Google** (`signInWithOAuth`, provider `google`). Every `redirectTo` is the **exact** production URL `https://<site>.netlify.app/login.html` (or `http://localhost:8888/login.html` locally). The password-recovery link also lands on `login.html`, which listens for `PASSWORD_RECOVERY` and calls `updateUser({ password })` (docs/04 login table). If a separate reset page is ever added, its exact URL must be added to the Supabase allow-list too; no wildcards in any host part (docs/04 T4, knowledge/supabase-auth-engineer/docs/redirect-urls.md).
3. On sign-up a `security definer` trigger on `auth.users` creates the `public.profiles` row with `role = 'user'` (docs/04 "Where the role lives"). The browser never inserts a profile.
4. `agents.html` reads the current session from supabase-js and sends `Authorization: Bearer <access_token>` on every `/api/agents*` call. No session → link to `login.html`; `401` → "sign in again"; `403` → "This page is for the site owner"; `503` → "try again in a minute" (do **not** sign out on 503). Hiding the page is convenience only; the function check is the security.
5. Each `/api/agents*` function calls `requireSuperAdmin(req)` from `netlify/functions/lib/auth.mjs` **before doing anything else**, in the order below.
6. Only after that does the function check the kill switch, the rate limit and the input, and call Claude or GitHub.

Because the function acts **as the user** under RLS, **no Supabase secret key (`sb_secret_...`) or legacy `service_role` key exists anywhere**: not in Netlify, not in the repo, not in the browser (decision D10).

## requireSuperAdmin: fail-closed order (copied from docs/04; must match exactly)
Each step either passes or returns; there is no path to "allowed" except the last line.

| # | Check | On failure |
|---|---|---|
| 0 | `SUPABASE_URL` is `https://…supabase.co` and `SUPABASE_PUBLISHABLE_KEY` **starts with `sb_publishable_`** (allow-list: rejects `sb_secret_…` **and** legacy `eyJ…` keys) | `500 {"error":"misconfigured"}` (never echoes the value), log `auth_misconfigured` |
| 1 | Header is exactly `Authorization: Bearer <token>`, token matches `^[A-Za-z0-9._-]+$` and is at most 4,096 characters | `401 {"error":"unauthorized"}` + `WWW-Authenticate: Bearer` |
| 2 | `GET {SUPABASE_URL}/auth/v1/user` with `apikey: <publishable>` and the user's Bearer token (what `auth.getUser(token)` calls), 5 s timeout. Response 200 with a UUID `id` | Supabase answers 4xx → `401 unauthorized`; 5xx, timeout or network error → `503 {"error":"auth_unavailable"}` |
| 3 | `GET {SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.<id>` with the **same user token** and the publishable key, so RLS applies, 5 s timeout. Exactly one row | 2xx with zero rows → `403 {"error":"forbidden"}`; 4xx → `403`; 5xx, timeout or network error → `503 auth_unavailable` |
| 4 | `role === 'super_admin'` (strict equality) | `403 {"error":"forbidden"}` |
| 5 | Any exception not handled above | `503 auth_unavailable` (never "allowed") |
| then | kill switch `AGENTS_ENABLED` → rate limit → input validation → Claude / GitHub | `503 agents_disabled`, `429 rate_limited`, `400 bad_request` |

Explicit rules that implementers keep getting wrong:
- **503 applies to both network calls.** The token check (step 2) and the profile read (step 3) each have their own `AbortSignal.timeout(5000)`; a 5xx, timeout or network error in **either** is `503 auth_unavailable`, never 401/403 and never "allowed".
- **Token cap before any network call:** a token over 4,096 characters, or with any character outside `^[A-Za-z0-9._-]+$`, is `401` with **no** upstream call (docs/04 T10).
- **User id must be a UUID.** If the `/auth/v1/user` response has no `id` matching the UUID pattern, treat it as rejected (`401`); the id is never put into the PostgREST URL unvalidated.
- **Role** comes only from `public.profiles`, never from `user_metadata` or a JWT claim (docs/04 rule 2).
- One body per class whatever the cause; the reason is logged as a short code with the user id, **never the token or an upstream body**.
- Worst-case auth cost: 2 × 5 s = 10 s of the 25 s budget.

## Agent list (gated only)
- `npm run build` runs `scripts/build-agents.mjs`, which reads the front matter of `.claude/agents/*.md` and writes **`netlify/functions/lib/agents-data.generated.mjs`** (`export default [{ name, persona, model, description, knowledge }]`). The file is git-ignored and regenerated on every build; `agents-list.mjs` imports it, so esbuild bundles it into the function (`node_bundler = "esbuild"`, knowledge/netlify-engineer/docs/config-and-deploy.md).
- It lives **outside `public/`**, so it is never served as a static file. `GET /api/agents` returns it only after `requireSuperAdmin`.
- **There is no `public/agents.json`** and nothing under `public/` lists agents (docs/04 checklist item 3: `GET /agents.json` → 404).
- `lib/` is the existing home of shared, non-route modules (`auth.mjs`, `finnhub.mjs`); none of them declares a `config.path`.

## Proposals and Approve (stored proposal id; decision D16, proposed)
Approve commits **only a proposal the server itself stored**; the browser never sends file paths or contents to Approve.
1. **Chat** (`agents-chat.mjs`): when Claude answers with a `propose_change` tool call, the function validates it once (allow-list, ≤ 10 files, ≤ 200 KB each, docs/04 rule 5) and, if valid, stores it in Netlify Blobs store **`agent-proposals`** under key `<proposalId>` (`crypto.randomUUID()`):
   `{ id, userId, agent, summary, files: [{ path, content }], sha256, createdAt, expiresAt }`
   - `sha256` = SHA-256 (hex, `node:crypto`) of `JSON.stringify(files sorted by path, as [{ path, content }])`.
   - `expiresAt` = `createdAt` + 24 h (Blobs has no TTL in our knowledge folder, so the function checks it on read and deletes expired entries).
   The response carries `proposal.id`, `proposal.sha256`, `summary`, the file list and a diff for display. An invalid proposal is returned as a reply with `proposal: null` and a short reason; it is never stored.
2. **Approve** (`agents-approve.mjs`) takes `{ "proposalId": "<uuid>" }` only. After `requireSuperAdmin`, kill switch and rate limit it:
   - rejects a non-UUID id (`400 bad_request`);
   - loads the proposal; missing, expired, or `userId` different from the caller → `404 {"error":"proposal_not_found"}` (same body for all three);
   - recomputes the SHA-256 of the stored files and compares it with the stored `sha256` (`422 {"error":"invalid_proposal"}` on mismatch);
   - re-validates every path and size against the allow-list (`422 {"error":"invalid_paths","paths":[...]}`);
   - commits **exactly those files** in one atomic commit (`force: false`, docs/04 GitHub section);
   - **deletes the proposal** after a successful commit (single use). On `409 main_moved` it keeps the proposal so the user can retry.
3. The diff and the agent reply are rendered with `textContent` only.

## Folders
```
public/                 static site (publish dir)
  index.html            watchlist (no account)
  stock.html            stock detail (no account)
  market.html           market status + news (no account)
  login.html            sign up, log in, log out, forgot/reset password, Continue with Google (only redirect target)
  agents.html           Agent Console (super_admin only; data comes from gated /api/agents)
  how-it-works.html, resources.html, offline.html
  js/auth.mjs           supabase-js client (PKCE), session helpers, authFetch() adding the Bearer token
  vendor/               supabase-js pinned single-file ESM bundle, only if D14 = vendor
  css/, js/, icons/, manifest.webmanifest, sw.js, _headers
  (no agents.json)
netlify/functions/      stock.mjs, search.mjs, market.mjs, config.mjs, agents-list.mjs, agents-chat.mjs, agents-approve.mjs
  lib/auth.mjs          requireSuperAdmin(req): table above
  lib/finnhub.mjs       Finnhub client + Blobs cache
  lib/agents-data.generated.mjs   build output, git-ignored, bundled into agents-list.mjs
scripts/build-agents.mjs          writes lib/agents-data.generated.mjs (run by npm run build)
src/shared/score.mjs    the mood score (pure function, shared by tests)
supabase/
  migrations/<timestamp>_profiles.sql   profiles table, role check, trigger, RLS policy, grants
  manual/promote-super-admin.sql        run once by the owner in the SQL editor (never by an agent)
tests/                  unit (node:test) + e2e (Playwright)
netlify.toml
```
`supabase/**` is outside the agent commit allow-list (docs/04 rule 5), so the Agent Console can never change the schema, the policies or the promotion script.

**Netlify Blobs stores:** `finnhub-cache` (D8), rate-limit counters, `agent-proposals` (D16).

**Config delivery:** `GET /api/config` (function `config.mjs`) rather than a committed `public/config.json`: the values come from Netlify env vars (one source of truth, change projects without a commit). It uses an **allow-list**: unless both vars are set and `SUPABASE_PUBLISHABLE_KEY` **starts with `sb_publishable_`**, it answers `500 {"error":"misconfigured"}` and never echoes the value. A deny-list on `sb_secret_` is not enough: a legacy `service_role` key starts with `eyJ` and would be served to everyone, bypassing RLS (docs/04 `GET /api/config`, T3). Response `Cache-Control: public, max-age=300`. Only `login.html` and `agents.html` call it.

## Environment variables
Full table with secret flags: docs/04-agent-console-and-security.md.

| Name | Secret? | Used by |
|---|---|---|
| `FINNHUB_API_KEY` | yes | stock, search, market |
| `ANTHROPIC_API_KEY` | yes | agents-chat |
| `GITHUB_TOKEN` | yes | agents-approve |
| `GITHUB_REPO` | no | agents-approve |
| `SUPABASE_URL` | no | config (served to browser), lib/auth.mjs |
| `SUPABASE_PUBLISHABLE_KEY` | no (must start `sb_publishable_`) | config (served to browser), lib/auth.mjs |
| `AGENTS_ENABLED` | no | agents-chat, agents-approve |
| Supabase secret / legacy service-role key | **not used** | must never be added (D10) |

## Service worker and auth
- The service worker never caches `/api/agents*`, `/api/config`, anything with `Authorization`, or Supabase requests (docs/04 rule 10), and never intercepts the Supabase origin.
- Stock data stays cacheable for offline use; nothing about auth is needed offline.

## Top risks and mitigations
| Risk | Mitigation |
|---|---|
| **Secrets / wrong key** (legacy `eyJ…` or `sb_secret_` key in `SUPABASE_PUBLISHABLE_KEY` served by `/api/config`) | Prefix allow-list `sb_publishable_` in config and lib/auth; secret scan before every push (docs/04 T3). |
| **Stolen super-admin session** (tokens in localStorage, XSS → Approve to `main`) | No inline script, strict CSP, `textContent` for all untrusted text, PKCE, exact redirect URLs, Approve only by stored proposal id, 10 approvals/day, kill switch (docs/04 T1, T4). |
| **Rate limits and cost** (Finnhub 429 / 30 calls/s; Claude spend; Netlify Free plan invocations) | Blobs cache with stale fallback (D8); chat 30/hour, approve 10/day; low Anthropic spend limit; `/api/config` cacheable 5 min. |
| **Time limits** (30 s CLI synchronous limit) | Under 25 s per request: auth ≤ 10 s, Finnhub 10 s timeout, one bounded Claude call per turn. |

## Why this shape
- **No build step** for the front end: plain ES modules. `npm run build` only generates the server-side agent list.
- **The function layer is the only place secrets exist.** The browser sees only the Supabase URL and publishable key, public by design.
- **Supabase only for identity and one table.** Stock data, rate-limit counters and proposals stay in Netlify Blobs.
- **Function signature** (modern Netlify Functions): `export default async (req, context) => new Response(...)`, with `export const config = { path: '/api/stock/:symbol' }`. Read env with `Netlify.env.get('NAME')` (or `process.env.NAME`).
- **CSP** (knowledge/security-engineer/docs/headers-and-csp.md): `connect-src 'self' https://<project>.supabase.co`. `script-src` is `'self'` if D14 = vendor (Vera's recommendation), or `'self' https://esm.sh` if D14 = esm.sh. Google sign-in is a full-page redirect, so it needs no CSP entry.

## Time limits
The Netlify CLI source sets `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` and `BACKGROUND_FUNCTION_TIMEOUT = 900` seconds (knowledge/software-architect/docs/platform-constraints.md). Production limits may differ by plan; the guide this project follows reports 60 seconds. Design for **under 25 seconds per request**: Finnhub calls have a 10 s timeout, and the two Supabase calls in `lib/auth.mjs` get 5 s each (auth ≤ 10 s). Claude uses `max_tokens` 4000 and its abort deadline is **25 s from request start**, not 25 s from the Claude call (docs/04 "Long jobs" says 25 s abort after up to 10 s of auth, which could reach 35 s and exceed the 30 s CLI limit; flagged to Vera).

## To verify before building (not in our knowledge folders)
- Netlify Blobs: whether a native expiry exists (we assume not and store `expiresAt`).
- Supabase TOTP MFA API and how the server would check it (D15, later); Supabase "allow new users to sign up" setting location (D13). Sol confirms against supabase.com/docs.

**Vendored libraries:** `public/vendor/supabase-js-2.120.0.mjs` (supabase-js 2.120.0, built by `npm run vendor`), SHA-256 `e5c21575dbf442b8450bbc934abe2232b30ae48c129ea7ec173bb0bb1a854474` (D14).
