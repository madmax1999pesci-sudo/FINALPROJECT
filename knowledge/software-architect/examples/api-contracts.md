# Worked example: API contracts

`GET /api/stock/:symbol` → 200
```json
{ "symbol": "AAPL", "name": "Apple Inc", "logo": "https://...", "currency": "USD",
  "quote": { "c": 196.2, "d": 3.1, "dp": 1.6, "h": 196.9, "l": 192.4, "o": 193.5, "pc": 193.1, "t": 1765900800 },
  "mood": { "score": 80, "verdict": "Strong day", "reasons": ["Most analysts rate it Buy", "Up 1.6% today"] },
  "range52": { "high": 210, "low": 150 },
  "analysts": { "period": "2026-12-01", "strongBuy": 12, "buy": 20, "hold": 8, "sell": 1, "strongSell": 0 },
  "news": [{ "headline": "...", "source": "...", "url": "https://...", "datetime": 1765890000 }],
  "asOf": 1765900800, "stale": false }
```
Errors: `400 {"error":"bad_symbol"}`, `404 {"error":"not_found"}`, `503 {"error":"rate_limited"}` + `Retry-After`.

`GET /api/search?q=apple` → `{ "results": [{ "symbol": "AAPL", "description": "APPLE INC", "type": "Common Stock" }] }`

`GET /api/market` → `{ "isOpen": true, "session": "regular", "holiday": null, "news": [...] }`

`POST /api/agents/chat` (Bearer token, super_admin; 401/403 per table below) `{ "agent": "finnhub-integrator", "messages": [...] }` → `{ "reply": "...", "proposal": { "summary": "...", "files": [...], "diff": "..." } | null }`

`POST /api/agents/approve` (Bearer token, super_admin; 401/403 per table below) `{ "agent": "...", "summary": "...", "files": [...] }` → `{ "commitSha": "...", "url": "..." }`; `409` if main moved; `422` with path errors.

## Config and auth (step 11)

`GET /api/config` (no auth) → 200, `Cache-Control: public, max-age=300`
```json
{ "supabaseUrl": "https://<project>.supabase.co", "supabasePublishableKey": "sb_publishable_..." }
```
Errors: `500 {"error":"misconfigured"}` if either env var is missing or the key starts with `sb_secret_` (never echo the value).

### Every `/api/agents/*` request
Header `Authorization: Bearer <Supabase access token>`. `netlify/functions/lib/auth.mjs` runs first, in this order, and fails closed:

| Status | Body | When |
|---|---|---|
| `401` + `WWW-Authenticate: Bearer` | `{"error":"unauthorized"}` | header missing or not `Bearer`, token empty, expired or rejected by Supabase Auth |
| `403` | `{"error":"forbidden"}` | token valid but `public.profiles.role` is not `super_admin`, or no profile row is readable |
| `503` | `{"error":"auth_unavailable"}` | Supabase Auth or the profiles read timed out (5 s) or failed |
| `503` | `{"error":"agents_disabled"}` | `AGENTS_ENABLED` is `false` (checked after auth) |
| `429` + `Retry-After` | `{"error":"rate_limited"}` | chat 30/hour/user, approve 10/day/user |

The same body is returned whatever the reason inside a class (expired vs forged token are both `unauthorized`); the detail goes to the function log as a short code only. The browser treats `401` as "sign in again", `403` as "this page is for the site owner".

`GET /api/agents` (Bearer, super_admin) → `{ "agents": [{ "name": "finnhub-integrator", "persona": "Penny", "model": "sonnet", "description": "...", "knowledge": "knowledge/finnhub-integrator/" }] }`; errors as the table above.

`POST /api/agents/chat` and `POST /api/agents/approve`: bodies as above; errors from the table above, plus `400 {"error":"bad_request"}` (unknown agent, message over 8,000 characters), `409` / `422` for approve.
