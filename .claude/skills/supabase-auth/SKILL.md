---
name: supabase-auth
description: Market Mood rules for Supabase Auth - publishable vs secret keys, the supabase-js sign-up/log-in/log-out/reset/Google calls, sending the access token to functions, server-side token and role verification, profiles table, redirect URLs, promoting the super admin.
---
# Supabase Auth (team rules)

Sources are in `knowledge/supabase-auth-engineer/docs/`; read them for exact quotes.

## Keys
- Browser: only the project URL and the **publishable key** (`sb_publishable_...`). It is safe to expose; Row Level Security decides what it can reach.
- Accept **only** keys starting `sb_publishable_` (allow-list, in `/api/config` and `lib/auth.mjs`). This rejects `sb_secret_...` and legacy `eyJ...` keys; a deny-list on `sb_secret_` alone is not enough (docs/04). Wrong key: `500 {"error":"misconfigured"}` before any network call.
- Secret key (`sb_secret_...`): bypasses RLS. Never in the browser, repo, prompt, test or log. Our design does not need it at all: functions verify the user with the user's own token plus the publishable key. If it is ever needed it lives only in a Netlify environment variable.
- Legacy `anon`/`service_role` keys are long `eyJ...` JWTs; do not use them in new code.

## Browser calls (supabase-js v2)
- Create the client with `createClient(url, publishableKey, { auth: { flowType: 'pkce' } })` (supabase-js 2.x defaults to implicit; docs/04).
- `supabase.auth.signUp({ email, password })`
- `supabase.auth.signInWithPassword({ email, password })`
- `supabase.auth.signOut()`
- `supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` })`; on the `PASSWORD_RECOVERY` event of `onAuthStateChange`, show a new-password form and call `supabase.auth.updateUser({ password })`.
- `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/' } })`
- Never call `signUp` with a role in `options.data`: users can edit `user_metadata`.
- Always show the same message for "unknown email" and "wrong password" and for reset requests.

## Calling our functions
- The browser gets the project URL and publishable key from `GET /api/config` (no auth; function `config.mjs`), not from a committed file.
- The Agents list comes from the gated `GET /api/agents` (Bearer, super_admin), never from a public `agents.json`.
- `const { data: { session } } = await supabase.auth.getSession()` then `fetch('/api/agents', { headers: { Authorization: 'Bearer ' + session.access_token } })`. Re-read the session on every call; supabase-js refreshes it.
- Hiding the Agents tab is only convenience. The function is the security.

## Server side (every `/api/agents/*` function, first thing)
Fail-closed order (docs/03-architecture.md; knowledge/software-architect/examples/api-contracts.md):
1. Missing header or not `Authorization: Bearer <token>` (or empty token): **401** `{"error":"unauthorized"}` + `WWW-Authenticate: Bearer`.
2. Verify the token with `supabase.auth.getUser(token)` (asks the Auth server; `GET {SUPABASE_URL}/auth/v1/user`). We do **not** use `getClaims`: it verifies locally, so a token ended by `signOut()` keeps working until it expires (docs/04, T8). Auth answers 4xx or the user id is not a UUID: **401**, same body. Token longer than 4,096 characters: 401 with no network call. Never trust `getSession()` on the server, and never decode a JWT by hand and believe it.
3. Supabase Auth or the profiles read unreachable, timed out (5 s) or failing: **503** `{"error":"auth_unavailable"}`.
4. Read `role` from `public.profiles` for that user id (query with the user's token and the publishable key, so RLS applies). Never read the role from `user_metadata`.
5. Role not exactly `super_admin`, or no readable profile row: **403** `{"error":"forbidden"}`. Any other unexpected error is a denial too.
6. Only then: kill switch (`agents_disabled` 503), rate limit (429), input checks.
7. Log the user id and a short outcome code, never the token. Same body for every reason inside a class.

## Database
- `public.profiles(id uuid primary key references auth.users on delete cascade, role text not null default 'user')`, RLS on, a `security definer set search_path = ''` trigger on `auth.users` inserts the row.
- `authenticated` gets only `select` on their own row. No insert, update or delete policy or grant, so nobody can change a role from the browser.
- Promote the first super admin by hand, never from the app: run `supabase/manual/promote-super-admin.sql` step by step in the Supabase SQL Editor (paste one step at a time, in order). It refuses the placeholder email and a second super admin. Do not paste a one-line `update` instead.

## Redirect URLs (Supabase Dashboard, Authentication, URL Configuration)
- Site URL: the exact Netlify site URL. Redirect URLs: the **exact production URLs** (e.g. `https://<site>.netlify.app/login.html`) and `http://localhost:8888/**` (Netlify dev port) only.
- **Never a wildcard in the host** (no `https://**--site.netlify.app/**`, no `*.netlify.app`): `**` matches `.` and `/`, so it also matches `https://evil.example/x--site.netlify.app/` (docs/04, T4). No deploy-preview patterns.

## Tests
- RLS tests are pgTAP files in `supabase/tests/`, run with `supabase test db` (knowledge/supabase-auth-engineer/docs/testing-rls-with-pgtap.md).
- Mock `fetch` for Supabase; cover no token, malformed header, empty token, token over 4,096 characters (no network call), bad token (401), user id not a UUID (401), role `user` (403), profile row missing (403), profiles 4xx (403), `super_admin` (200), wrong/missing env key (500 `misconfigured`).
- Supabase down or timeout (hung fetch, 5 s `AbortSignal.timeout`) -> **503** `{"error":"auth_unavailable"}`; profiles 5xx or timeout -> **503** `auth_unavailable`.
- Working, run example: `knowledge/supabase-auth-engineer/examples/require-super-admin.mjs`.
