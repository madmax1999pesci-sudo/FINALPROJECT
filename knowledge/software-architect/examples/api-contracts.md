# Worked example: API contracts

Security source of truth: docs/04-agent-console-and-security.md. Architecture: docs/03-architecture.md. If a status code or body here differs from docs/04, docs/04 wins.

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

News headlines, summaries and sources are untrusted text: the browser renders them with `textContent`, never `innerHTML` (docs/04 rule 8).

## Config (public)

`GET /api/config` (no auth) → 200, `Cache-Control: no-store` (tiny call; a rotated key takes effect immediately)
```json
{ "supabaseUrl": "https://<project>.supabase.co", "supabasePublishableKey": "sb_publishable_..." }
```
Errors: `500 {"error":"misconfigured"}` **unless** both env vars are set and `SUPABASE_PUBLISHABLE_KEY` **starts with `sb_publishable_`** (allow-list; a `sb_secret_…` or legacy `eyJ…` service_role key is refused). The value is never echoed.

Browser client: `createClient(supabaseUrl, supabasePublishableKey, { auth: { flowType: 'pkce' } })`. Every `redirectTo` is an exact allowed URL (`https://<site>.netlify.app/login.html` or `http://localhost:8888/login.html`).

## Every `/api/agents*` request (list, chat, approve)
Header `Authorization: Bearer <Supabase access token>`. `netlify/functions/lib/auth.mjs` (`requireSuperAdmin`) runs first, fails closed. Copied from docs/04:

| # | Check | On failure |
|---|---|---|
| 0 | `SUPABASE_URL` is `https://…supabase.co` and `SUPABASE_PUBLISHABLE_KEY` **starts with `sb_publishable_`** (allow-list: rejects `sb_secret_…` **and** legacy `eyJ…` keys) | `500 {"error":"misconfigured"}` (never echoes the value), log `auth_misconfigured` |
| 1 | Header is exactly `Authorization: Bearer <token>`, token matches `^[A-Za-z0-9._-]+$` and is at most 4,096 characters | `401 {"error":"unauthorized"}` + `WWW-Authenticate: Bearer` |
| 2 | `GET {SUPABASE_URL}/auth/v1/user` with `apikey: <publishable>` and the user's Bearer token (what `auth.getUser(token)` calls), 5 s timeout. Response 200 with a UUID `id` | Supabase answers 4xx → `401 unauthorized`; 5xx, timeout or network error → `503 {"error":"auth_unavailable"}` |
| 3 | `GET {SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.<id>` with the **same user token** and the publishable key, so RLS applies, 5 s timeout. Exactly one row | 2xx with zero rows → `403 {"error":"forbidden"}`; 4xx → `403`; 5xx, timeout or network error → `503 auth_unavailable` |
| 4 | `role === 'super_admin'` (strict equality) | `403 {"error":"forbidden"}` |
| 5 | Any exception not handled above | `503 auth_unavailable` (never "allowed") |
| then | kill switch `AGENTS_ENABLED` → rate limit → input validation → Claude / GitHub | `503 agents_disabled`, `429 rate_limited`, `400 bad_request` |

- 503 applies to **both** the token check (step 2) and the profile read (step 3), each with its own 5 s timeout.
- Token over 4,096 characters or with a disallowed character → 401 with **no** upstream call. A missing or non-UUID user id → 401.
- `429` carries `Retry-After`; limits: chat 30/hour/user, approve 10/day/user.
- One body per class; detail goes to the log as a short code with the user id, never the token or an upstream body.
- Browser: `401` → "sign in again"; `403` → "This page is for the site owner"; `503` → "try again in a minute" (no sign-out).

## `GET /api/agents`
→ 200 `{ "agents": [{ "name": "finnhub-integrator", "persona": "Penny", "model": "sonnet", "description": "...", "knowledge": "knowledge/finnhub-integrator/" }] }`. Read from `netlify/functions/lib/agents-data.generated.mjs` (built by `npm run build`, bundled with the function, outside `public/`). There is **no `public/agents.json`** (`GET /agents.json` → 404). Errors: the table above.

## `POST /api/agents/chat`
Request: `{ "agent": "finnhub-integrator", "messages": [{ "role": "user", "content": "..." }] }`
Response 200:
```json
{ "reply": "...",
  "proposal": { "id": "3f6c0a2e-...-uuid", "sha256": "<64 hex>", "summary": "...",
                "files": [{ "path": "public/js/stock.mjs", "bytes": 1234 }], "diff": "..." } }
```
or `"proposal": null`. The server has already stored the proposal (Netlify Blobs `agent-proposals`, key = `id`, 24 h expiry, bound to the caller's user id); `sha256` is over the stored files, sorted by path. An invalid proposal (path outside the allow-list, > 10 files, > 200 KB a file) is not stored: `proposal: null` and the reply explains why.
Errors: the table above, plus `400 {"error":"bad_request"}` (unknown agent, a message over 8,000 characters, malformed body).
`reply` and `diff` are untrusted: render with `textContent` only.

## `POST /api/agents/approve`
Request: `{ "proposalId": "<uuid from chat>" }`. **No paths or file contents are accepted from the browser**; any other field is ignored.
Response 200: `{ "commitSha": "...", "url": "https://github.com/<owner>/<repo>/commit/<sha>" }`. The proposal is deleted after the commit (single use).
Errors, after the table above:
| Status | Body | When |
|---|---|---|
| `400` | `{"error":"bad_request"}` | `proposalId` missing or not a UUID |
| `404` | `{"error":"proposal_not_found"}` | no such proposal, expired, or stored for another user (same body for all) |
| `422` | `{"error":"invalid_proposal"}` | recomputed SHA-256 of the stored files does not match the stored `sha256` |
| `422` | `{"error":"invalid_paths","paths":["..."]}` | re-validation against the allow-list, file count or size fails |
| `409` | `{"error":"main_moved"}` | `PATCH refs/heads/main` with `force: false` rejected; proposal kept so the user can retry |
| `502` | `{"error":"github_failed"}` | any other GitHub error (upstream body never echoed) |
