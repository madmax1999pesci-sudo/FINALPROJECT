# Knowledge: supabase-auth-engineer (Sol)

Read in this order:
1. `docs/api-keys.md`: publishable vs secret keys (before touching any key or env var).
2. `docs/profiles-and-rls.md`: the profiles table, trigger, RLS, and the `user_metadata` warning.
3. `docs/verify-tokens-on-the-server.md`: sessions, JWTs, `getUser(token)` vs `getClaims()`.
4. `docs/supabase-js-calls.md`: exact method signatures and the password reset flow.
5. `docs/redirect-urls.md`: what to allow for Netlify and `http://localhost:8888`.
6. `docs/google-signin.md`: Continue with Google setup (from the project guide; verify before relying on it).
7. `docs/testing-rls-with-pgtap.md`: pgTAP tests for RLS (`supabase/tests/`, `supabase test db`, `set local role`, `throws_ok` 42501). Read before editing `supabase/tests/`.
8. `examples/`: run each with `node` from the repo root.
   - `require-super-admin.mjs`: server helper tested against a fake Supabase (mocked fetch).
   - `browser-auth-calls.mjs`: the browser call shapes and the Bearer header.
   - `profiles.sql`: profiles table, trigger and RLS (reviewed, not run: no Postgres in the sandbox).
Also read `docs/04-agent-console-and-security.md` and `docs/03-architecture.md` in the repo.
