# Build plan (step 12)

How the orchestrator (Kai) builds Market Mood. Inputs: `docs/01` to `docs/05`, `docs/03-architecture.md` (boxes, folders, data flow), `knowledge/software-architect/examples/api-contracts.md` (JSON contracts, including 401/403), `docs/decisions.md` (D1 to D16 accepted). Security source of truth: `docs/04-agent-console-and-security.md` (Vera); where any file disagrees with it on auth, docs/04 wins.

Rule from `.claude/skills/team-workflow`: every expert whose inputs are ready runs in the same wave; every output is reviewed by at least one other expert before it is accepted; hand-offs go through the orchestrator only.

## Before wave 1
- `agent-builder` (Ada) has created **`supabase-auth-engineer` (Sol)** with a `knowledge/supabase-auth-engineer/` folder sourced from supabase.com/docs (password auth, password reset, `signInWithOAuth` with Google, URL configuration, publishable keys, RLS, `getUser`), and the roster lists Sol. If not, that is wave 0.
- The open decisions at the end of this file are answered (or the recommendations accepted).

## Wave 1: foundations (all in parallel; each needs only the docs and contracts)

| Expert | Produces | Feeds |
|---|---|---|
| **netlify-engineer** (Nova) | `netlify.toml`, `package.json` (`@netlify/blobs`, `@supabase/supabase-js` pinned, test tools, `npm test`, `npm run build`), `public/_headers` (CSP: `connect-src` `https://<project>.supabase.co`; `script-src 'self'` if D14 = vendor, plus `https://esm.sh` only if D14 = esm.sh), `netlify/functions/config.mjs` (`GET /api/config`, **allow-list**: `500 misconfigured` unless the key starts with `sb_publishable_`), `.gitignore` entry for `netlify/functions/lib/agents-data.generated.mjs`; if D14 = vendor, `public/vendor/supabase-js-<version>.mjs` with its version and SHA-256 noted in docs/03 | everyone (runtime, scripts); Pip and Sol (`/api/config`, CSP) |
| **finnhub-integrator** (Penny) | `netlify/functions/lib/finnhub.mjs` (header auth, 10 s timeout, Blobs cache per D8, 429 → stale or 503), `stock.mjs`, `search.mjs`, `market.mjs`, `src/shared/score.mjs` | Pip (data for pages), Quinn (tests) |
| **supabase-auth-engineer** (Sol) | `supabase/migrations/<timestamp>_profiles.sql` (table, `role` check `('user','super_admin')` default `'user'`, `security definer` trigger, RLS select-own, no insert/update/delete policy), `supabase/manual/promote-super-admin.sql`, `netlify/functions/lib/auth.mjs` (`requireSuperAdmin(req)` exactly per the fail-closed table in docs/04 and docs/03: `sb_publishable_` allow-list, token ≤ 4,096 chars, UUID user id, 5 s timeout per Supabase call, 503 on 5xx/timeout for both calls, no secret key), `public/js/auth.mjs` (client from `/api/config` with `{ auth: { flowType: 'pkce' } }`, every `redirectTo` an exact allowed URL, sign up, log in, log out, forgot/reset password, Google, `authFetch()` adding the Bearer token) | Otto (`requireSuperAdmin`), Pip (`auth.mjs` for `login.html`/`agents.html`), owner (SQL scripts) |
| **ux-designer-apple-hig** (Wren) | Flows and copy for every page, including login states: sign up, check your email, wrong password, forgot password sent, set new password, Google error, signed out, "This page is for the site owner" (403), session expired (401) | Pip, Otto, Sable |
| **ui-designer-apple-liquid-glass** (Sable) | Design tokens and `public/css/` (glass surfaces, type, score dial, form fields, buttons, dark mode) | Pip, Otto |
| **security-engineer** (Vera) | Threat-model update for auth in `docs/04`, security checklist as test cases (401/403 on every `/api/agents/*` route, no secret key in repo or env, role not changeable by a user, `user_metadata` ignored) | Quinn (tests), wave 3 reviews |
| **qa-engineer** (Quinn) | Test plan, fixtures, `node:test` contract tests written from `api-contracts.md` (red until wave 2), unit tests for `score.mjs` | wave 2 authors, wave 4 gate |

## Wave 2: features (parallel; needs wave 1)

| Expert | Produces | Needs from wave 1 |
|---|---|---|
| **pwa-mobile-engineer** (Pip) | News and all upstream text rendered with `textContent` (never `innerHTML`); `index.html`, `stock.html`, `market.html`, `how-it-works.html`, `resources.html`, `offline.html`, `login.html`, page scripts, `manifest.webmanifest`, icons, `sw.js` (never caches `/api/agents/*`, `/api/config`, or Supabase requests) | Nova's config, Penny's API, Sol's `auth.mjs`, Wren's copy, Sable's CSS |
| **agent-console-engineer** (Otto) | `scripts/build-agents.mjs` (writes `netlify/functions/lib/agents-data.generated.mjs`, outside `public/`; **no `public/agents.json`**), `agents-list.mjs` (`GET /api/agents`, imports the generated list), `agents-chat.mjs` (validates a `propose_change` once and **stores it in Netlify Blobs `agent-proposals`** with `id` = `crypto.randomUUID()`, caller's user id, SHA-256 of the files, 24 h expiry), `agents-approve.mjs` (takes **only `{proposalId}`**; loads the stored proposal, checks owner, expiry and SHA-256, re-validates paths and sizes, commits exactly those files, deletes the proposal; D16), each calling `requireSuperAdmin` first, then kill switch, rate limit, validation; `agents.html` + its script using `authFetch()`, rendering replies and diffs with `textContent` only | Sol's `lib/auth.mjs`, Nova's build/env, Vera's checklist, Wren's copy |
| **supabase-auth-engineer** (Sol) | Function tests for `lib/auth.mjs` with mocked fetch: every row of the fail-closed table (misconfigured key incl. `eyJ…` → 500 misconfigured, no header, `Basic`, empty, 5,000-char token with no fetch, Auth 4xx → 401, Auth 5xx/timeout → 503, non-UUID id → 401, zero rows → 403, profile 5xx/timeout → 503, `user` → 403, `super_admin` → pass) | own wave 1 output, Quinn's fixtures |
| **qa-engineer** (Quinn) | Playwright e2e on phone viewports: stock pages without an account, login form, agents page signed out / as user / as super_admin (Supabase mocked at the network layer); docs/04 security checklist items 1 to 10; Approve with an unknown, expired, other user's or already-used `proposalId` → 404; `GET /agents.json` → 404 | wave 1 contracts |

## Wave 3: peer reviews (all in parallel)

| Reviewer | Reviews |
|---|---|
| **security-engineer** (Vera) | Sol's SQL and `lib/auth.mjs` and `js/auth.mjs`; Otto's three functions and the proposal store (D16); Nova's `config.mjs` (allow-list) and `_headers`; every `innerHTML` in `public/` (should be none for untrusted text); Penny's input validation. Blocks on any secret, missing auth check, or role read from `user_metadata`. |
| **supabase-auth-engineer** (Sol) | Otto's use of `requireSuperAdmin` on every route; Pip's `login.html` flows and redirect handling |
| **software-architect** (Rowan) | Every function and page against `api-contracts.md` and the folder layout |
| **qa-engineer** (Quinn) | Behaviour: runs `npm test` and e2e, reports failures to the author |
| **ux-designer-apple-hig** (Wren) + **ui-designer-apple-liquid-glass** (Sable) | Every visible page, copy in place, login and 403 states |
| **accessibility-tester** (Ari) | All pages, especially form labels, error announcements and focus on `login.html`, non-colour score signals |
| **link-checker** (Lin) | Links in `resources.html`, docs and knowledge notes |

## Wave 4: fixes, then release
1. Authors fix review findings in parallel; only changed items are re-reviewed by the same reviewer.
2. Quinn runs the release gate: `npm test` green, e2e green on `npx netlify dev` (port 8888).
3. Vera runs the secret scan on the staged diff (`sk-`, `ghp_`, `github_pat_`, `sb_secret_`, 20-character Finnhub key).
4. Kai commits one logical change per commit with area prefixes and pushes to `main` (D4).
5. The owner completes the checklist below (some steps can be done any time before; steps 6 to 8 need the deploy).

## Owner's manual setup checklist
Nothing here is done by an agent. Never paste a key into chat, a file or a commit.

**Supabase project**
- [ ] 1. Create a Supabase project (free plan). From the project's API settings copy the **Project URL** and the **publishable key** (`sb_publishable_...`). Do **not** copy, create an env var for, or share the secret key (`sb_secret_...`) (D10).
- [ ] 2. Run the migration: open the SQL editor, paste `supabase/migrations/<timestamp>_profiles.sql`, run it. Check that `public.profiles` exists, RLS is enabled, and there is one select policy and no insert/update/delete policy.
- [ ] 3. Authentication → Providers → Email: enabled, **Confirm email on** (recommended), sensible minimum password length.
- [ ] 4. Authentication → URL Configuration:
  - Site URL: `https://<your-site>.netlify.app`
  - Redirect URLs, **exact production URLs only**: `https://<your-site>.netlify.app/login.html` (sign-in, Google return **and** password reset; the app sends every `redirectTo` to this page). If a separate reset-password page is ever added, add its exact URL too. For local development add `http://localhost:8888/**`.
  - **No wildcard in any host part** (never `*.netlify.app`, never `https://**--<your-site>.netlify.app/**`), no `https://<your-site>.netlify.app/**`, no deploy-preview patterns: `**` also matches `.` and `/`, so a host wildcard can send reset codes to an attacker's site (docs/04 T4, knowledge/supabase-auth-engineer/docs/redirect-urls.md).
  - In the Authentication settings: **anonymous sign-ins off** (docs/04).

**Google Cloud (Continue with Google)**
- [ ] 5. In Google Cloud Console: create a project, configure the OAuth consent screen as **External**, leave it in **Testing**, add your own Google address as the only **test user** (D12). Create an **OAuth client ID** of type *Web application*; set the authorized redirect URI to the **callback URL shown on Supabase's Google provider page** (on your `<project>.supabase.co` domain). Paste the Google client ID and client secret into Supabase → Authentication → Providers → Google and enable it. The Google client secret lives only in Supabase, never in Netlify or the repo.

**Netlify**
- [ ] 6. Site configuration → Environment variables: add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (not secret); `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` (each marked **Contains secret values**); `GITHUB_REPO` (`owner/repo`); `AGENTS_ENABLED` (`true`). Then **Deploys → Trigger deploy** so functions pick them up (knowledge/netlify-engineer/docs/config-and-deploy.md). For `npx netlify dev`, link the site so the same vars load locally; no `.env` file in the repo.

**Become super admin**
- [ ] 7. On the deployed site open `login.html`, sign up with email (confirm the email) or Continue with Google.
- [ ] 8. In the Supabase SQL editor, open `supabase/manual/promote-super-admin.sql`, put your own email where it says so, run it once, and check the result shows `super_admin` for exactly one row (D11).
- [ ] 8b. If D13 is accepted: after step 8, turn off new sign-ups in the Supabase Authentication settings (Sol confirms the exact setting name), then check that a new sign-up attempt is refused.

**Check it works**
- [ ] 9. Signed out, open `agents.html`: you see "Sign in to use agents." with a Sign In button (no automatic redirect; docs/ux-flows.md). Signed in as a second, ordinary test account: "This page is for the site owner" and `/api/agents` answers 403. Signed in as you: the agent list loads. Stock pages work in a private window with no account. `https://<your-site>.netlify.app/agents.json` answers 404.

## Open decisions for the owner (recommendations in bold)
Recorded in `docs/decisions.md`; proposed ones wait for the owner.
1. Where the browser gets supabase-js: **D14, proposed**. Vera recommends a **vendored copy in `public/vendor/`** (only `'self'` in `script-src`); the architect earlier recommended pinned esm.sh and now agrees with vendoring.
2. Config delivery: **`GET /api/config` function** with the `sb_publishable_` allow-list (in docs/03 and docs/04).
3. Agent list: **resolved** in docs/04 and docs/03: only the gated `GET /api/agents`; no `public/agents.json`.
4. Email confirmation: **on** (docs/04).
5. Open registration: **D13, proposed**: **turn off new sign-ups after the owner has registered and been promoted.**
6. MFA (TOTP) for the super admin: **D15, proposed: later**, after v1 ships.
7. Approve by server-stored proposal id: **D16, proposed: yes** (build it in wave 2 as Otto's work, step 12).
