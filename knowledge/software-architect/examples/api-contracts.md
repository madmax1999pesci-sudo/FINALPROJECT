# Worked example: API contracts

Security source of truth: docs/04-agent-console-and-security.md. Architecture: docs/03-architecture.md. If a status code or body here differs from docs/04, docs/04 wins.
Checked against `netlify/functions/*.mjs` in the wave 3 review (2026-12-14). Every error body is `{"error":"<code>"}` (plus the extra fields shown) and carries `Cache-Control: no-store`.

## Public Finnhub proxy (stock, search, market)

Shared by all three routes, in this order (`stock.mjs`, `search.mjs`, `market.mjs`, `lib/http.mjs`, `lib/ratelimit.mjs`, `lib/finnhub.mjs`):

| Status | Body | When |
|---|---|---|
| `405` | `{"error":"method_not_allowed"}` + `Allow: GET` | any method other than GET |
| `429` | `{"error":"rate_limited"}` + `Retry-After: <seconds to window end>` | our own limit: **60 requests / minute / IP, one counter shared by the three routes** (Blobs store `ratelimits`, key = truncated SHA-256 of the IP). Fails **open** on a Blobs error or a missing IP. |
| `400` | `bad_symbol` (stock) / `bad_query` (search) | input validation (after the rate limit, so bad input still counts) |
| `503` | `{"error":"rate_limited"}` + `Retry-After: 60` | **Finnhub** answered 429 and nothing is cached (D8). Same code as the 429 above; the browser tells them apart by status. |
| `502` | `{"error":"upstream_error"}` | Finnhub network error, timeout (10 s), non-2xx or bad JSON, and nothing is cached |
| `500` | `{"error":"misconfigured"}` | `FINNHUB_API_KEY` missing, or Finnhub answered 401/403 |

Any upstream failure with a cached copy answers 200 with `stale: true` instead.

### `GET /api/stock/:symbol`
Symbol is URL-decoded, trimmed, upper-cased, then must match `^[A-Z0-9.\-]{1,15}$`. 200, `Cache-Control: public, max-age=30`:
```json
{ "symbol": "AAPL", "name": "Apple Inc", "logo": "https://...", "currency": "USD",
  "quote": { "c": 196.2, "d": 3.1, "dp": 1.6, "h": 196.9, "l": 192.4, "o": 193.5, "pc": 193.1, "t": 1765900800 },
  "mood": { "score": 80, "verdict": "Strong day", "reasons": ["Most analysts rate it Buy", "Up 1.6% today"] },
  "range52": { "high": 210, "low": 150 },
  "analysts": { "period": "2026-12-01", "strongBuy": 12, "buy": 20, "hold": 8, "sell": 1, "strongSell": 0 },
  "news": [{ "headline": "...", "source": "...", "url": "https://...", "datetime": 1765890000, "image": "https://...", "summary": "..." }],
  "asOf": 1765900800, "stale": false }
```
- `name` falls back to the symbol, `logo` to `""`, `currency` to `"USD"` when the profile call fails.
- `range52` and `analysts` are `null` when the data is missing. `news` is at most 10 items from the last 7 days (headline ≤ 300, summary ≤ 300, source ≤ 100 chars); `[]` if the news call fails.
- Only the quote call is required; profile, metric, recommendation and news failures degrade to the fallbacks above.
- Errors: the shared table, plus `404 {"error":"not_found"}` when the quote is `c === 0 && t === 0`.

### `GET /api/search?q=apple`
`q` is trimmed; 1 to 40 characters, else `400 {"error":"bad_query"}`. 200, `Cache-Control: public, max-age=300`:
`{ "results": [{ "symbol": "AAPL", "description": "APPLE INC", "type": "Common Stock" }] }`
At most 10 results, `Common Stock` first, `description` ≤ 120 characters.

### `GET /api/market`
200, `Cache-Control: public, max-age=30`:
`{ "isOpen": true, "session": "regular", "holiday": null, "news": [ ...same item shape as stock... ], "stale": false }`
Only market-status is required; a failed general-news call gives `news: []`. `session` ≤ 20 and `holiday` ≤ 100 characters, else `null`.

News headlines, summaries and sources are untrusted text: the browser renders them with `textContent`, never `innerHTML` (docs/04 rule 8).

## Config (public)

`GET /api/config` (no auth) → 200, `Cache-Control: no-store` (tiny call; a rotated key takes effect immediately)
```json
{ "supabaseUrl": "https://<project>.supabase.co", "supabasePublishableKey": "sb_publishable_..." }
```
Errors (all `Cache-Control: no-store`):
- `405 {"error":"method_not_allowed"}` for any method other than GET (no `Allow` header).
- `500 {"error":"misconfigured"}` **unless** `SUPABASE_URL` matches `^https://[a-z0-9-]+\.supabase\.co$` and `SUPABASE_PUBLISHABLE_KEY` **starts with `sb_publishable_`** (allow-list; a `sb_secret_…` or legacy `eyJ…` service_role key is refused). The value is never echoed.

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
| then | kill switch `AGENTS_ENABLED` → method → rate limit → input validation → Claude / GitHub | see the table below |

After auth, in this order (all bodies `Cache-Control: no-store`; `lib/agents-registry.mjs`, `lib/ratelimit.mjs`):

| Status | Body | When | Routes |
|---|---|---|---|
| `503` | `{"error":"agents_disabled"}` | kill switch: `AGENTS_ENABLED` is not `"true"` (unset means disabled; D17) | list, chat, approve |
| `405` | `{"error":"method_not_allowed"}` | wrong method (GET for list, POST for chat/approve). Checked **after** auth and the kill switch, so an unauthenticated wrong-method call gets 401, not 405 | list, chat, approve |
| `429` | `{"error":"rate_limited"}` + `Retry-After: <seconds>` | chat 30/hour/user, approve 10/day/user (Blobs store `ratelimits`, fixed window, not atomic: D20) | chat, approve |
| `503` | `{"error":"store_unavailable"}` | the rate-limit store (or, on approve, the proposal store) cannot be read; fails **closed** | chat, approve |
| `400` | `{"error":"bad_request"}` | input validation (per route below) | chat, approve |
| `500` | `{"error":"misconfigured"}` | list: the agent registry cannot load; chat: `ANTHROPIC_API_KEY` or GitHub config missing; approve: GitHub config missing. Never echoes values | list, chat, approve |

- 503 applies to **both** the token check (step 2) and the profile read (step 3), each with its own 5 s timeout.
- Token over 4,096 characters or with a disallowed character → 401 with **no** upstream call. A missing or non-UUID user id → 401.
- One body per class; detail goes to the log as a short code with the user id, never the token or an upstream body.
- Browser: `401` → "sign in again" (session-ended screen, D19); `403` → "This page is for the site owner"; `503` → "try again in a minute" (no sign-out).

## `GET /api/agents`
→ 200 `{ "agents": [{ "name": "finnhub-integrator", "persona": "Penny", "model": "sonnet", "description": "...", "knowledge": "knowledge/finnhub-integrator/", "knowledgeFiles": ["README.md", "..."] }] }`. No prompt bodies, no knowledge text.

Source: **`netlify/functions/lib/agents-data.generated.mjs`**, written by `scripts/build-agents.mjs` during `npm run build`, git-ignored, bundled into the agent functions by esbuild, outside `public/`. It exports:
- `AGENTS`: `[{ name, persona, model, description, knowledge, knowledgeFiles }]` (the list; no bodies);
- `PROMPTS`: `{ [name]: { body, knowledgeText } }` (system prompt + knowledge text, used **only** by chat, never returned to the browser);
- `default`: the same array as `AGENTS`.
`lib/agents-registry.mjs` reads `m.AGENTS ?? m.default` and `m.PROMPTS`; if the file is missing (local `npm test` without a build) it falls back to reading `.claude/agents/` at runtime. There is **no `public/agents.json`** (`GET /agents.json` → 404).
Errors: the tables above (list has no rate limit and no input).

## `POST /api/agents/chat`
Request (body ≤ 512 KB): `{ "agent": "finnhub-integrator", "messages": [{ "role": "user", "content": "..." }] }`
`400 bad_request` when: the body is malformed or too big; `agent` is not a known name (≤ 64 chars, exact match); `messages` is empty or over 40 items, roles do not alternate `user`/`assistant` starting **and** ending with `user`, or any `content` is empty or over 8,000 characters.

Response 200:
```json
{ "reply": "...",
  "proposal": { "id": "3f6c0a2e-...-uuid", "sha256": "<64 hex>", "summary": "...", "expiresAt": 1765987200000,
                "files": [{ "path": "public/js/stock.mjs", "bytes": 1234, "isNew": false, "additions": 12, "deletions": 3 }],
                "diff": "<unified diff text>" } }
```
or `"proposal": null`. The server has already stored the proposal (Netlify Blobs `agent-proposals`, key = `id`, `expiresAt` = ms epoch, 24 h, bound to the caller's user id); `sha256` is over the stored files, sorted by path. `proposal: null` with an explanatory note appended to `reply` (still **200**) when: no summary; path outside the allow-list, > 10 files, > 200 KB a file; GitHub could not be read for the diff; or the proposal store write failed. Nothing is stored in those cases.

Errors: the tables above, plus:
| Status | Body | When |
|---|---|---|
| `502` | `{"error":"claude_failed"}` | Claude API error or unusable answer (upstream body never echoed) |
| `504` | `{"error":"claude_timeout"}` | Claude did not answer before the deadline (25 s from request start minus a 4 s reserve for the diff and store) |

`reply` and `diff` are untrusted: render with `textContent` only.

## `POST /api/agents/approve`
Request (body ≤ 4 KB): `{ "proposalId": "<uuid from chat>" }`. The server reads **only** `proposalId`; any other field is ignored, and no paths or file contents are ever taken from the browser (D18).
Response 200: `{ "commitSha": "...", "url": "https://github.com/<owner>/<repo>/commit/<sha>" }`. The proposal is deleted after the commit (single use; a failed delete is only logged).
Errors, after the tables above:
| Status | Body | When |
|---|---|---|
| `400` | `{"error":"bad_request"}` | body malformed, or `proposalId` missing or not a UUID |
| `503` | `{"error":"store_unavailable"}` | the proposal store cannot be read |
| `404` | `{"error":"proposal_not_found"}` | no such proposal, expired, or stored for another user (same body for all) |
| `422` | `{"error":"invalid_proposal"}` | recomputed SHA-256 of the stored files does not match the stored `sha256` |
| `422` | `{"error":"invalid_paths","paths":["..."]}` | re-validation against the allow-list, file count or size fails |
| `409` | `{"error":"main_moved"}` | `PATCH refs/heads/main` with `force: false` rejected |
| `504` | `{"error":"github_timeout"}` | GitHub did not answer before the 25 s deadline. **The commit may or may not exist**: the user must check GitHub before approving again |
| `502` | `{"error":"github_failed"}` | any other GitHub error (upstream body never echoed) |

On every failure after the proposal is loaded (409, 502, 504) the proposal is **kept**, so the user can retry.
