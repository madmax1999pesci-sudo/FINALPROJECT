Source: npm package `@netlify/types` 4.0.0, `dist/main.d.ts`, interface `BaseContext` (the `Context` type that `@netlify/functions` 7.0.0 re-exports); https://www.npmjs.com/package/@netlify/types
Retrieved: 2026-12-14 (with `npm pack @netlify/types@4.0.0`). The prose docs at https://docs.netlify.com/build/functions/api/ were **blocked** in this environment and are not verified; re-check them when the host is allowed.

# `context.ip` in Netlify Functions

- The second argument of a modern function, `export default async (req, context) => {}`, has the type `Context`. Its `BaseContext` part declares, verbatim:
  `account: { id: string }`, `cookies`, `deploy`, `geo: Geo`, **`ip: string`**, `requestId: string`, `server`, `site`, `url: URL`, `user?`, `waitUntil(promise)`.
- So `context.ip` is a **string with the client's IP address** as Netlify sees it. The type says nothing about IPv4 vs IPv6 or proxies; treat it as an opaque key.
- How we use it: `netlify/functions/lib/ratelimit.mjs` (`ipRateLimit`) keys the public 60 requests/minute limit on a truncated SHA-256 of `context.ip`, and falls back to the `x-nf-client-connection-ip` request header when `context.ip` is empty (for example in unit tests that pass no context). If neither exists the limiter **fails open** (api-contracts.md).
- Never log or store the raw IP: hash it first (privacy; docs/04).
- Not verified here: whether `netlify dev` fills `context.ip` locally (expect `127.0.0.1` or `::1`), and the exact meaning of the `x-nf-client-connection-ip` header (it is used by Netlify's edge, but this folder has no official source for it yet; suggested follow-up for agent-builder once docs.netlify.com is reachable).
