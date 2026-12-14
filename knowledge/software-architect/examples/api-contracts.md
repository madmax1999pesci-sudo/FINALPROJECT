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

`POST /api/agents/chat` (Bearer token) `{ "agent": "finnhub-integrator", "messages": [...] }` → `{ "reply": "...", "proposal": { "summary": "...", "files": [...], "diff": "..." } | null }`

`POST /api/agents/approve` (Bearer token) `{ "agent": "...", "summary": "...", "files": [...] }` → `{ "commitSha": "...", "url": "..." }`; `409` if main moved; `422` with path errors.
