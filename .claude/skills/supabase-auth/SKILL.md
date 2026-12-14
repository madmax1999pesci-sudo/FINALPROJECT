---
name: supabase-auth
description: Market Mood rules for Supabase Auth - publishable vs secret keys, the supabase-js sign-up/log-in/log-out/reset/Google calls, sending the access token to functions, server-side token and role verification, profiles table, redirect URLs, promoting the super admin.
---
# Supabase Auth (team rules)

Sources are in `knowledge/supabase-auth-engineer/docs/`; read them for exact quotes.

## Keys
- Browser: only the project URL and the **publishable key** (`sb_publishable_...`). It is safe to expose; Row Level Security decides what it can reach.
- Secret key (`sb_secret_...`): bypasses RLS. Never in the browser, repo, prompt, test or log. Our design does not need it at all: functions verify the user with the user's own token plus the publishable key. If it is ever needed it lives only in a Netlify environment variable.
- Legacy `anon`/`service_role` keys are long `eyJ...` JWTs; do not use them in new code.

## Browser calls (supabase-js v2)
- `supabase.auth.signUp({ email, password })`
- `supabase.auth.signInWithPassword({ email, password })`
- `supabase.auth.signOut()`
- `supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` })`; on the `PASSWORD_RECOVERY` event of `onAuthStateChange`, show a new-password form and call `supabase.auth.updateUser({ password })`.
- `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/' } })`
- Never call `signUp` with a role in `options.data`: users can edit `user_metadata`.
- Always show the same message for "unknown email" and "wrong password" and for reset requests.

## Calling our functions
- `const { data: { session } } = await supabase.auth.getSession()` then `fetch('/api/agents/...', { headers: { Authorization: 'Bearer ' + session.access_token } })`. Re-read the session on every call; supabase-js refreshes it.
- Hiding the Agents tab is only convenience. The function is the security.

## Server side (every `/api/agents/*` function, first thing)
1. Read `Authorization: Bearer <token>`; missing or malformed gives 401.
2. Verify the token: `supabase.auth.getUser(token)` (asks the Auth server) or `supabase.auth.getClaims(token)` (verifies the signature, locally on asymmetric keys). Invalid gives 401. Never trust `getSession()` on the server, and never decode a JWT by hand and believe it.
3. Read `role` from `public.profiles` for that user id (query with the user's token and the publishable key, so RLS applies). Never read the role from `user_metadata`.
4. Role must be exactly `super_admin`, otherwise 403. Fail closed: any error is a denial.
5. Log the user id and outcome, never the token.

## Database
- `public.profiles(id uuid primary key references auth.users on delete cascade, role text not null default 'user')`, RLS on, a `security definer set search_path = ''` trigger on `auth.users` inserts the row.
- `authenticated` gets only `select` on their own row. No insert, update or delete policy or grant, so nobody can change a role from the browser.
- Promote the first super admin by hand, in the Supabase SQL editor (never from the app):
  `update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = 'YOU@example.com');`

## Redirect URLs (Supabase Dashboard, Authentication, URL Configuration)
- Site URL: the Netlify site URL. Redirect URLs: the Netlify URL and `http://localhost:8888/**` (Netlify dev port). Prefer exact paths in production; `**` is for local and previews.

## Tests
- Mock `fetch` for Supabase; cover no token, malformed header, bad token, role `user`, role `super_admin`, profile row missing, Supabase down.
