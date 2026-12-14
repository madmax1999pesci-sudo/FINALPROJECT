# 03. Architecture: static Netlify site plus Netlify Functions

```
 Phone / browser (PWA)
   │  HTML, CSS, vanilla JS modules, service worker (offline shell + last data)
   │
   ├── GET  /api/stock/:symbol      ─┐
   ├── GET  /api/search?q=          │  Netlify Functions (Node 20+, ESM)
   ├── GET  /api/market             │  - add FINNHUB_API_KEY server-side
   │                                 │  - cache in Netlify Blobs (TTL per endpoint)
   │                                 └─►  Finnhub REST API  (finnhub.io/api/v1)
   │
   ├── GET  /api/agents             ─┐  require Supabase access token + role super_admin
   ├── POST /api/agents/chat        │  ─►  Claude Messages API (ANTHROPIC_API_KEY)
   ├── POST /api/agents/approve     │  ─►  GitHub REST API (GITHUB_TOKEN, one repo)
   │                                 └─    commit to main ─► Netlify auto-redeploy
   │
   └── Supabase Auth (browser uses only URL + publishable key)
```

## Folders
```
public/                 static site (publish dir)
  index.html            watchlist
  stock.html            stock detail
  market.html           market status + news
  agents.html           Agent Console (super_admin only)
  how-it-works.html, resources.html, offline.html
  css/, js/, icons/, manifest.webmanifest, sw.js, _headers
netlify/functions/      stock.mjs, search.mjs, market.mjs, agents-*.mjs, lib/
src/shared/score.mjs    the mood score (pure function, shared by tests)
supabase/migrations/    profiles table + RLS
tests/                  unit (node:test) + e2e (Playwright)
netlify.toml
```

## Why this shape
- **No build step** for the front end: plain ES modules keep the project understandable and fast to deploy.
- **The function layer is the only place secrets exist.** The browser never sees `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY` or `GITHUB_TOKEN`.
- **Caching in Netlify Blobs** (`@netlify/blobs`: `getStore('finnhub-cache')`, `store.get`, `store.setJSON`) keeps us far below Finnhub's free-plan per-minute limit, and holds the agent rate-limit counters.
- **Function signature** (modern Netlify Functions): `export default async (req, context) => new Response(...)`, with `export const config = { path: '/api/stock/:symbol' }`. Read env with `Netlify.env.get('NAME')` (or `process.env.NAME`). Confirm against docs.netlify.com before building (blocked during research).

## Time limits
The Netlify CLI source sets `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` and `BACKGROUND_FUNCTION_TIMEOUT = 900` seconds. Production limits for synchronous functions may differ by plan; the step-by-step guide this project follows reports 60 seconds. Design for **under 25 seconds per request**: Finnhub calls have a 10-second timeout (the official client's `DEFAULT_TIMEOUT = 10`), agent calls use bounded `max_tokens`.
