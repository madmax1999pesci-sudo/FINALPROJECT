# 04. Agent Console and its security

Owner: security-engineer (Vera). Architecture: docs/03-architecture.md. API bodies: knowledge/software-architect/examples/api-contracts.md. Decisions: D4, D5, D6, D9 to D12 in docs/decisions.md.

## What it does
An **Agents** page (`agents.html`) inside the deployed app, for the super admin only:
1. **Lists** every agent in `.claude/agents/` (name, persona, model, description, knowledge folder) through the **gated `GET /api/agents`** (Bearer token, `super_admin`). The build step writes the list to a file **outside `public/`** that only the function reads; **there is no `public/agents.json`** and nothing under `public/` lists agents, so a signed-out visitor learns nothing about the team. (Was: a public static `public/agents.json`; changed on the architect's recommendation, build-plan open decision 3.)
2. Lets the super admin chat with any agent. `POST /api/agents/chat` builds the request server-side: the agent file's body as `system`, its knowledge files appended (bounded size), the agent's model, and the chat history.
3. Lets an agent **propose a change**: the agent is given one tool, `propose_change`, with input `{ summary, files: [{ path, content }] }`. The function returns the proposal and a diff to the browser; **nothing is committed yet**.
4. **Approve**: `POST /api/agents/approve` re-checks the user, re-checks every path against the allow-list, and commits all files in one atomic commit to `main`. Netlify sees the push and redeploys.

## Accounts: Supabase Auth (D9 to D12)
Stock pages need **no account**. An account matters only for the Agent Console.

### Login options
| Option | supabase-js call (knowledge/supabase-auth-engineer/docs/supabase-js-calls.md) | Notes |
|---|---|---|
| Sign up (email + password) | `supabase.auth.signUp({ email, password })` | Never pass a role (or anything) in `options.data`: it becomes `user_metadata`, which users can edit. Email confirmation **on**. |
| Log in | `supabase.auth.signInWithPassword({ email, password })` | Same message for "unknown email" and "wrong password". |
| Log out | `supabase.auth.signOut()` | Default scope is global (all devices); offline fallback `signOut({ scope: 'local' })`. |
| Forgot password | `resetPasswordForEmail(email, { redirectTo })`, then on `PASSWORD_RECOVERY` call `updateUser({ password })` | Same message whether or not the email exists. `redirectTo` must be an exact allowed URL. |
| Continue with Google | `signInWithOAuth({ provider: 'google', options: { redirectTo } })` | Google app stays in **Testing** with the owner as only test user (D12). Google client secret lives only in the Supabase dashboard. |
| Not offered | magic link, phone, anonymous sign-ins | Keep **anonymous sign-ins disabled** in the dashboard. |

Browser client: created with **only** `SUPABASE_URL` and the publishable key from `GET /api/config`, with `auth: { flowType: 'pkce' }`. supabase-js 2.x defaults to `flowType: 'implicit'` and stores the session (access **and refresh** token) in `localStorage` (auth-js 2.120.0 `dist/module/GoTrueClient.js`, `DEFAULT_OPTIONS` and storage setup). PKCE keeps tokens out of the URL fragment; localStorage storage is why XSS is our top auth threat (below).

### Where the role lives
- `public.profiles(id → auth.users on delete cascade, email, role text not null default 'user', created_at)` with the named check constraint `profiles_role_check` (role in ('user','super_admin')) and the partial unique index `profiles_one_super_admin` (at most one `super_admin`; a second one fails with 23505). Both are added idempotently, also to a pre-existing profiles table. Migration: `supabase/migrations/20261214000000_profiles.sql`.
- **Grants:** everything revoked from `anon` and `authenticated`; `authenticated` gets back **only `select`**. Grants are checked before policies, so no write is possible from the browser even if a policy is added by mistake (knowledge/supabase-auth-engineer/docs/profiles-and-rls.md).
- **RLS:** on, with exactly **one** policy: `select` `to authenticated` `using ((select auth.uid()) = id)`. The migration drops every other policy on the table, so leftovers from a Supabase quickstart (for example "Public profiles are viewable by everyone") cannot leak emails and roles.
- **Trigger:** `public.handle_new_user()` is `security definer set search_path = ''`, writes only `(id, email)` (role comes from the default), and `execute` is revoked from `public, anon, authenticated`.
- **Never** read the role from `user_metadata` or from a JWT claim. Supabase docs: "Any signed-in user can add, overwrite, or remove fields in their `user_metadata`... Don't use user metadata... in RLS policies or authorization logic." The JWT `role` claim is the Postgres role (`authenticated`), not our app role.
- **Promotion** (D11): exactly one `super_admin`, set by the owner running `supabase/manual/promote-super-admin.sql` in the SQL editor. Guards: refuses the placeholder email, refuses an **unconfirmed** email (`auth.users.email_confirmed_at is null`), refuses if another `super_admin` exists (also enforced by the index `profiles_one_super_admin`), and must change exactly one row. No app screen, API or agent can change a role; `supabase/**` is outside the agent commit allow-list.

### requireSuperAdmin: fail-closed order
`netlify/functions/lib/auth.mjs` runs **first** in every `/api/agents*` function (including `GET /api/agents`). Each step either passes or returns; there is no path to "allowed" except the last line.

| # | Check | On failure |
|---|---|---|
| 0 | `SUPABASE_URL` is `https://…supabase.co` and `SUPABASE_PUBLISHABLE_KEY` **starts with `sb_publishable_`** (allow-list: rejects `sb_secret_…` **and** legacy `eyJ…` keys) | `500 {"error":"misconfigured"}` (never echoes the value), log `auth_misconfigured` |
| 1 | Header is exactly `Authorization: Bearer <token>`, token matches `^[A-Za-z0-9._-]+$` and is at most 4,096 characters | `401 {"error":"unauthorized"}` + `WWW-Authenticate: Bearer` |
| 2 | `GET {SUPABASE_URL}/auth/v1/user` with `apikey: <publishable>` and the user's Bearer token (what `auth.getUser(token)` calls), 5 s timeout. Response 200 with a UUID `id` | Supabase answers 4xx → `401 unauthorized`; 5xx, timeout or network error → `503 {"error":"auth_unavailable"}` |
| 3 | `GET {SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.<id>` with the **same user token** and the publishable key, so RLS applies, 5 s timeout. Exactly one row | 2xx with zero rows → `403 {"error":"forbidden"}`; 4xx → `403`; 5xx, timeout or network error → `503 auth_unavailable` |
| 4 | `role === 'super_admin'` (strict equality) | `403 {"error":"forbidden"}` |
| 5 | Any exception not handled above | `503 auth_unavailable` (never "allowed") |
| then | kill switch `AGENTS_ENABLED` → rate limit → input validation → Claude / GitHub | `503 agents_disabled`, `429 rate_limited`, `400 bad_request` |

- One body per class, whatever the cause (expired vs forged token are both `unauthorized`). The reason goes to the function log as a short code with the user id, **never the token or an upstream body**.
- Browser: `401` → "sign in again"; `403` → "This page is for the site owner"; `503` → "try again in a minute" (do **not** sign the user out on `503`).
- `getUser(token)` is our choice over `getClaims(token)`: `getClaims` verifies the signature locally on asymmetric keys (verify-tokens-on-the-server.md), so it cannot see that a session was ended by `signOut()` until the access token expires. Signing out from all devices is our stolen-session response, so we ask the Auth server.
- Never use `getSession()` on the server, and never decode a JWT by hand and trust it.

### `GET /api/config`
Public, no auth. Returns `{ supabaseUrl, supabasePublishableKey }`. Same **allow-list** as step 0: if the key does not start with `sb_publishable_` it answers `500 {"error":"misconfigured"}` and never echoes the value. A deny-list on `sb_secret_` alone is not enough: a legacy `service_role` key starts with `eyJ` (api-keys.md) and would bypass RLS for anyone who loads the page.

## Claude Messages API (read from platform.claude.com)
- `POST https://api.anthropic.com/v1/messages`, headers `x-api-key`, `anthropic-version` (examples show `2026-10-21`), `content-type: application/json`.
- Body: `model`, `max_tokens`, `system`, `messages` (`role` user/assistant), optional `tools`, `tool_choice`, `stream`.
- Tool definition: `name` (`^[a-zA-Z0-9_-]{1,128}$`), `description`, `input_schema` (JSON Schema with `"type": "object"`). The model answers with `stop_reason: "tool_use"` and a `tool_use` block `{ id, name, input }`; results go back as a `tool_result` block with `tool_use_id`.
- Streaming events: `message_start`, `content_block_start`, `content_block_delta` (`text_delta`, `input_json_delta`), `content_block_stop`, `message_delta`, `message_stop`, `ping`, `error`.
- Model IDs from the models page: `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`. Agent files say `opus` / `sonnet` / `haiku`; the function maps them to these IDs in one table.

## GitHub atomic commit (from GitHub's official OpenAPI description)
1. `GET /repos/{owner}/{repo}/git/ref/heads/main` → current commit sha.
2. `POST /repos/{owner}/{repo}/git/trees` with `base_tree` = that commit's tree and `tree: [{ path, mode: "100644", type: "blob", content }]`.
3. `POST /repos/{owner}/{repo}/git/commits` with `message`, `tree`, `parents: [sha]`.
4. `PATCH /repos/{owner}/{repo}/git/refs/heads/main` with `{ sha: newCommit, force: false }`. If main moved, this fails, and the user is asked to retry, so nothing is overwritten.

## Security rules (most important first)
1. **Server-side authorization on every request.** Every `/api/agents*` function, including the list, runs `requireSuperAdmin` first (order above). Only `super_admin` passes. Hiding the Agents tab is convenience, not security.
2. **Role lives in `public.profiles`, never in `user_metadata` or a JWT claim.** Users may read only their own row and hold no insert/update/delete grant or policy; promotion is the manual, guarded SQL script.
3. **No Supabase secret key anywhere.** Functions act as the user (user token + publishable key, under RLS). Config and auth helper accept only keys starting `sb_publishable_`.
4. **Fine-grained GitHub token** limited to *Only select repositories* → this repo, permission **Contents: Read and write**, with an expiry (GitHub docs: default 30 days, 1 to 366). Stored only in Netlify as a secret value.
5. **Path allow-list for commits.** Agents may change only `public/**`, `src/**`, `netlify/functions/**`, `docs/**`, `knowledge/**`, `.claude/**`, `tests/**`. Never `netlify.toml`, `package.json`, `package-lock.json`, `supabase/**`, `.github/**`, `public/_headers`, `public/_redirects`, `.claude/settings*.json`, `public/vendor/**` (vendored libraries such as supabase-js), `.env*`, or anything containing `..`. Max 10 files, 200 KB each.
6. **No secrets in the browser.** The browser has only the Supabase URL and the publishable key. `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` exist only as Netlify environment variables marked "Contains secret values".
7. **Rate limits and spend caps.** Per-user counters in Netlify Blobs: 30 chat requests per hour, 10 approvals per day. Use a separate Anthropic workspace with a low monthly spend limit.
8. **Prompt-injection and output hygiene.** News headlines, file contents and **agent replies** are untrusted data: render them with `textContent` (never `innerHTML`). The approve endpoint never trusts the proposal: it re-validates paths and sizes server-side, and the human reviews the diff.
9. **Security headers** in `public/_headers`: strict `Content-Security-Policy` (scripts from self and the Supabase JS module host only; `connect-src` self and the Supabase project; `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`. No inline scripts.
10. **Never cached:** the service worker does not cache `/api/agents*`, `/api/config`, anything with `Authorization`, or Supabase requests.
11. **Kill switches.** `AGENTS_ENABLED=false` disables chat and approve without a deploy; revoking the GitHub token stops commits instantly; "sign out everywhere" plus a password reset ends a stolen session.

## Environment variables
| Name | Secret? | Where it lives | Used by |
|---|---|---|---|
| `FINNHUB_API_KEY` | yes | Netlify env, "Contains secret values" | stock, search, market functions |
| `ANTHROPIC_API_KEY` | yes | Netlify env, "Contains secret values" | agents-chat |
| `GITHUB_TOKEN` | yes | Netlify env, "Contains secret values" | agents-approve |
| `GITHUB_REPO` | no | Netlify env | `owner/repo` the token may write to |
| `SUPABASE_URL` | no (public) | Netlify env | config (served to browser), lib/auth.mjs |
| `SUPABASE_PUBLISHABLE_KEY` | no (public, `sb_publishable_…`) | Netlify env | config (served to browser), lib/auth.mjs |
| `AGENTS_ENABLED` | no | Netlify env | kill switch |
| **Supabase secret key (`sb_secret_…`) / legacy `service_role`** | — | **not used anywhere**: not in Netlify, the repo, the browser, a test or a prompt (D10) | nothing. If one is ever found, rotate it. |
| Google OAuth client secret | yes | Supabase dashboard (Google provider) only | Supabase Auth |

## Supabase dashboard settings (owner checklist)
- Authentication → URL Configuration: **Site URL** = the exact Netlify URL. **Redirect URLs** = the exact production page(s) (e.g. `https://<site>.netlify.app/login.html`) and `http://localhost:8888/**`. **No wildcard in the host part** and no deploy-preview patterns (see threat T4).
- Email confirmation **on**. Anonymous sign-ins **off**.
- New sign-ups: see decision for the user (recommend turning them off once the owner has registered).

## Threats specific to auth
| # | Threat | Severity | Mitigation |
|---|---|---|---|
| T1 | **Stolen session via XSS.** supabase-js keeps access and refresh tokens in `localStorage`; any script on our origin can read them. With the super admin's token an attacker can chat (spend) and **Approve commits to `main`**, which ship to every visitor. | Critical | No inline script, strict CSP, render all untrusted text (news, agent replies, diffs) with `textContent`; vendor supabase-js instead of allowing a public CDN in `script-src` (decision); allow-list + 10 approvals/day; response: sign out everywhere, reset password, revoke `GITHUB_TOKEN`, set `AGENTS_ENABLED=false`, revert `agents(...)` commits. |
| T2 | **Self-promotion.** A user edits `user_metadata` or writes to `profiles`. | Critical | Role only from `profiles`; no write grant or policy; tests 17 to 23 in `supabase/tests/profiles_rls.test.sql`. |
| T3 | **Wrong key in the browser.** Someone pastes the secret or legacy `service_role` key into `SUPABASE_PUBLISHABLE_KEY`; `/api/config` would publish an RLS-bypass key. | Critical | Prefix allow-list `sb_publishable_` in config and auth helper; secret scan before every push. |
| T4 | **Redirect URL wildcards.** `**` matches any characters including `.` and `/` (redirect-urls.md), so a host pattern like `https://**--site.netlify.app/**` also matches `https://evil.example/x--site.netlify.app/`. An attacker requests a password reset or OAuth sign-in for the owner with `redirectTo` pointing at their own site and receives the code or tokens. | High | Exact production URLs only; `**` only in the path of `localhost`; never `*.netlify.app`; use PKCE. |
| T5 | **Open registration.** Anyone can sign up (role `user`, nothing extra). Risks: sign-up spam, confirmation-email abuse of the free-plan email quota, and a wider surface if a bug ever trusts "signed in" instead of "super_admin". | Medium | Server checks role, never "is logged in"; email confirmation on; decision to disable sign-ups after the owner registers. |
| T6 | **Email squatting on the owner's address.** Someone registers the owner's email before the owner confirms; a careless promotion would elevate the squatter. | Medium | Promote script refuses unconfirmed emails and requires exactly one match. |
| T7 | **Google OAuth in Testing.** Only listed test users can sign in; Google shows an "unverified app" screen. Adding a tester grants nothing in our app (role `user`). The client secret could leak if copied around. | Low | Owner is the only test user (D12); secret only in the Supabase dashboard; publishing to production is a later decision. |
| T8 | **Replay after logout.** A copied access token stays valid until expiry (5 min to 1 h, sessions doc). | Medium | `getUser(token)` (Auth server) rather than local `getClaims`; global sign-out. |
| T9 | **Leftover permissive policies.** A pre-existing `profiles` table keeps a `using (true)` select policy. | High (fixed) | Migration drops every other policy on `public.profiles`; test 7 asserts exactly one policy, test 28 that no policy is `true`, unconditioned or a write policy. |
| T10 | **Auth endpoint flooding.** Unauthenticated requests to `/api/agents*` each cost a function call plus a Supabase Auth call. | Low | Token shape and length check before any network call; optional per-IP limit for 401s in Blobs. |
| T11 | **Account enumeration.** Different messages for unknown email vs wrong password, or for reset requests. | Low | One generic message for each flow. |

## Security checklist (test cases for qa-engineer)
1. Every `/api/agents*` route (`GET /api/agents`, `POST /api/agents/chat`, `POST /api/agents/approve`): no header → 401; `Basic x` → 401; `Bearer ` (empty) → 401; 5,000-char token → 401 with **no** upstream call; Supabase rejects token → 401; role `user` with `user_metadata.role = super_admin` → 403; no profile row → 403; profile read 500 → 503; Auth 503 / timeout → 503; `super_admin` → 200.
2. Every 401/403/503 body is exactly the documented JSON; no token, key or upstream body appears in the response or the log.
3. `GET /agents.json` → 404; no file under `public/` lists agents.
4. `/api/config` returns 500 `misconfigured` when the key starts with `sb_secret_` or `eyJ`, or is missing; the value never appears in the body.
5. Repo and built site contain no `sb_secret_`, `eyJ…` JWT, `sk-ant-`, `ghp_`, `github_pat_` (knowledge/security-engineer/examples/secret-scan.mjs).
6. `supabase/tests/profiles_rls.test.sql` passes (`supabase test db`).
7. Promote script: placeholder, unconfirmed email, unknown email and "second admin" each raise and change nothing.
8. Sign-up request never contains `role` (or `options.data`).
9. Service worker never caches `/api/agents*`, `/api/config` or Supabase responses.
10. Agent reply containing `<img src=x onerror=alert(1)>` renders as text.

## Long jobs within Netlify's time limits
Each chat turn is one bounded Claude call (`max_tokens` 4000). The **whole request** has a 25 s deadline counted from its start: auth takes at most 10 s (two 5 s Supabase calls), and the Claude call is aborted at whatever remains of the 25 s, so a request never reaches the 30 s function limit. Multi-step work is driven by the browser: the user sends the next message. Background functions (900 s in the CLI) are not needed for v1.
