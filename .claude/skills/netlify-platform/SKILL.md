---
name: netlify-platform
description: How Market Mood uses Netlify - function signature and paths, env vars, Netlify Blobs, time limits, netlify.toml and _headers. Use for any function, deploy or config work.
---
# Netlify platform

- Functions in `netlify/functions/*.mjs`, modern signature:
  ```js
  export default async (req, context) => Response.json({ ok: true });
  export const config = { path: "/api/stock/:symbol" };   // context.params.symbol
  ```
- Env: `Netlify.env.get("FINNHUB_API_KEY")` (falls back to `process.env` in tests).
- Blobs: `import { getStore } from "@netlify/blobs"; const store = getStore("finnhub-cache"); await store.setJSON(key, value); await store.get(key, { type: "json" });`
- Time: keep every request under 25 s (CLI enforces 30 s for synchronous functions; background functions 900 s, not used).
- `netlify.toml`: `[build] publish = "public"`, `functions = "netlify/functions"`, `command = "npm run build"` (generates the agent list into a file outside `public/`, served only by the gated `GET /api/agents`; never a public `public/agents.json`); `[functions] node_bundler = "esbuild"`.
- Headers in `public/_headers`; SPA-style redirects are not needed (multi-page).
- Local run: `npx netlify dev` on port 8888.
- Free plan: no paid password protection (decision D5); watch credits and function invocations.
