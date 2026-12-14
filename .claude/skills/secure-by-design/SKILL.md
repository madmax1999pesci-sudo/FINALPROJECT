---
name: secure-by-design
description: Market Mood security rules - secrets only in Netlify env vars, server-side auth on every function, path allow-list for agent commits, input validation, security headers, rate limits.
---
# Secure by design

1. **Secrets live only in Netlify environment variables** marked "Contains secret values": `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`. Never in code, docs, tests, chat, logs or the browser. Read them with `Netlify.env.get()` / `process.env` inside functions only.
2. **The browser gets only public values:** `SUPABASE_URL` and the publishable key (`sb_publishable_...`). The Supabase secret key and legacy `service_role` key are **not used anywhere** (D10); config and auth code accept only keys starting `sb_publishable_` (allow-list, so a legacy `eyJ...` key is refused too).
3. **Every `/api/agents*` request** (list, chat, approve) runs `requireSuperAdmin` first: Bearer token → verify with Supabase Auth (`getUser`) → read `role` from `public.profiles` with the user's own token under RLS → must equal `super_admin`. Fails closed: 401 `unauthorized`, 403 `forbidden`, 503 `auth_unavailable`; never "allowed" on an error (docs/04). Hiding a button is not security.
4. **Role is never read from `user_metadata` or a JWT claim** (users can edit `user_metadata`; the JWT `role` is the Postgres role). It lives only in `public.profiles`, which the browser can read (own row) but never write; promotion is the manual script `supabase/manual/promote-super-admin.sql`.
5. **Validate all input:** symbols match `^[A-Z0-9.\-]{1,15}$` (uppercase first), search queries max 40 characters, chat messages max 8,000 characters.
6. **Agent commit allow-list:** `public/**`, `src/**`, `netlify/functions/**`, `docs/**`, `knowledge/**`, `.claude/**`, `tests/**`. Deny `public/vendor/**`, `public/_headers`, `public/_redirects`, `.claude/settings*.json`, `netlify.toml`, `package*.json`, `supabase/**`, `.github/**`, any path with `..`, absolute paths, or a leading `.` segment other than `.claude`. Max 10 files, 200 KB each. Enforced server-side at Approve time.
7. **Rate limits** in Netlify Blobs: chat 30/hour/user, approve 10/day/user, Finnhub proxy 60/minute/IP.
8. **Headers:** strict CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` denying camera/microphone/geolocation.
9. **Errors never echo secrets or upstream bodies** to the browser; log a short code instead.
10. **Kill switch:** `AGENTS_ENABLED=false` disables chat and approve.
