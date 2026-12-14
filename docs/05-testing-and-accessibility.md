# 05. Testing and accessibility

## Test layers
| Layer | Tool | What |
|---|---|---|
| Unit | `node --test` | mood score (every band edge, missing data, `h == l`), path allow-list, model mapping, diff builder |
| Function | `node --test` with a mocked `fetch` | stock/search/market functions with fake Finnhub responses, 429 handling, caching; agents functions with fake Supabase and fake GitHub |
| End to end | Playwright (Chromium, plus an iPhone and a Pixel device profile) | watchlist add/remove, stock detail renders reasons, offline mode with service worker, Agents page denies non-admins, full Approve flow against a mocked GitHub |
| Live smoke (manual, after deploy) | browser | one real Finnhub call, install on a real phone |

Never call real Finnhub, Claude or GitHub from automated tests: use fixtures recorded from the documented field shapes.

## Accessibility bar (WCAG 2.2 AA)
- Text contrast at least 4.5:1 (3:1 for large text), including text on glass/blur backgrounds.
- The score is never colour-only: number + verdict word + reasons list.
- All controls reachable by keyboard, visible focus ring, 44 × 44 pt minimum touch targets (Apple HIG).
- `aria-live="polite"` for the score update and for the agent chat transcript.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- Automated scans with `@axe-core/playwright` on every page in the e2e suite.

## Auth and database

### Database tests (pgTAP)
- `supabase/tests/profiles_rls.test.sql` has 27 assertions on `public.profiles`: RLS on, anon holds no privilege, `authenticated` has `select` only (no column grant on `role`), exactly one SELECT policy, `handle_new_user()` not callable by anon/authenticated, the sign-up trigger creates one row per account (role `user`, email copied), the role check constraint, anon and signed-in users denied insert/update/delete (`42501`), user 1 and user 2 see only their own row, an empty `sub` sees nothing, denied writes leave the data intact, and deleting an `auth.users` row cascades. Everything runs in one transaction that is rolled back.
- Run on a machine with Docker and the Supabase CLI: `supabase start && supabase test db` (expected last line `Result: PASS`). Never against the live project.
- Manual script check (`supabase/manual/promote-super-admin.sql`): placeholder email refuses; an email with no account refuses (0 rows); a real email promotes exactly one row; a second different email refuses while another super_admin exists; re-running for the same email is harmless.
- Last verified 2026-12-14 on a local PostgreSQL 16.15 + pgTAP 1.3.2 harness (not the Supabase CLI): migration applied twice cleanly, 37/37 ok, and a mutation check (re-granting all to anon and authenticated) made 9 tests fail, so the revokes are really tested.

### Local harness (no Docker)
An approximation of Supabase, not the real thing: `apt install postgresql-16 postgresql-16-pgtap`, then in a scratch database create `anon`, `authenticated`, `service_role` (nologin), `supabase_auth_admin` owning schema `auth` with `auth.users (id uuid pk default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}')`, `auth.uid()` as `nullif(current_setting('request.jwt.claim.sub', true), '')::uuid`, schema `extensions`, `alter database ... set search_path = "$user", public, extensions`, usage on `public` for the three roles, and `alter default privileges for role postgres in schema public grant all on tables/functions/sequences to anon, authenticated, service_role` (this is what makes the migration's `revoke` meaningful). Then pipe the migration twice and the test file into `psql` as `postgres`.

### Function-level auth cases (for the agents functions, mocked `fetch` for Supabase)
Contract: `knowledge/software-architect/examples/api-contracts.md` (401 + `WWW-Authenticate: Bearer`, 403, 503). Each case also asserts that Finnhub, Claude and GitHub were never called.

| Case | Expected |
|---|---|
| No `Authorization` header | 401 `unauthorized` |
| Not `Bearer` (e.g. `Basic x`), or empty token | 401 |
| Bad, expired or forged token (Supabase Auth rejects) | 401 (same body for all) |
| Valid token, profile role `user` | 403 `forbidden` |
| Valid token, `user_metadata.role = "super_admin"` or `role: admin` claim but profile role `user` | 403 (metadata is never trusted) |
| Valid token, profile role `super_admin` | 200 path continues |
| Valid token, no profile row (empty result) | 403 |
| Supabase Auth or profiles read fails, times out (5 s) or returns 5xx | 503 `auth_unavailable` (fail closed) |
| `AGENTS_ENABLED=false` with a valid super_admin | 503 `agents_disabled` (after auth) |
| Logs | contain user id and outcome, never the token |
