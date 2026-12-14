---
name: secure-by-design
description: Market Mood security rules - secrets only in Netlify env vars, server-side auth on every function, path allow-list for agent commits, input validation, security headers, rate limits.
---
# Secure by design

1. **Secrets live only in Netlify environment variables** marked "Contains secret values": `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`. Never in code, docs, tests, chat, logs or the browser. Read them with `Netlify.env.get()` / `process.env` inside functions only.
2. **The browser gets only public values:** `SUPABASE_URL` and the publishable key (`sb_publishable_...`). Never the Supabase secret key.
3. **Every `/api/agents/*` request** verifies the Supabase access token server-side and checks `profiles.role = 'super_admin'`. Hiding a button is not security.
4. **Role is never read from `user_metadata`** (users can edit it).
5. **Validate all input:** symbols match `^[A-Z0-9.\-]{1,15}$` (uppercase first), search queries max 40 characters, chat messages max 8,000 characters.
6. **Agent commit allow-list:** `public/**`, `src/**`, `netlify/functions/**`, `docs/**`, `knowledge/**`, `.claude/**`, `tests/**`. Deny `netlify.toml`, `package*.json`, `supabase/**`, `.github/**`, any path with `..`, absolute paths, or a leading `.` segment other than `.claude`. Max 10 files, 200 KB each. Enforced server-side at Approve time.
7. **Rate limits** in Netlify Blobs: chat 30/hour/user, approve 10/day/user, Finnhub proxy 60/minute/IP.
8. **Headers:** strict CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` denying camera/microphone/geolocation.
9. **Errors never echo secrets or upstream bodies** to the browser; log a short code instead.
10. **Kill switch:** `AGENTS_ENABLED=false` disables chat and approve.
