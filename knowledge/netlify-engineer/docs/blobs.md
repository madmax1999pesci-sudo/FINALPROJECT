Source: README of npm @netlify/blobs 11.1.13 (https://github.com/netlify/primitives/tree/main/packages/blobs)
Retrieved: 2026-12-14

# Netlify Blobs

- "To start reading and writing data, you must first get a reference to a store using the `getStore` method."
- Inside a Netlify Function the context is automatic: `import { getStore } from "@netlify/blobs"; const store = getStore("my-store"); await store.get("my-key")`.
- Methods we use: `store.get(key, { type: "json" })`, `store.setJSON(key, value)`, `store.delete(key)`.
- Default consistency is eventual; pass `consistency: "strong"` where a read must see the latest write (rate-limit counters).
- Stores: `finnhub-cache` (API cache), `ratelimits` (per-user counters).
