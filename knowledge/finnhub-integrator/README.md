# Knowledge: finnhub-integrator (Penny)

Read in this order:
1. `docs/finnhub-endpoints.md`: every endpoint and field we use (before writing any function).
2. `docs/auth-and-limits.md`: key handling, 429, per-second cap (before anything that calls Finnhub).
3. `docs/caching.md`: TTLs and stale fallback.
4. `examples/score.mjs`: the mood score as a pure function (run: `node examples/score.mjs`).
5. `examples/finnhub-client.mjs`: header auth, timeout, cache, 429 fallback with a fake fetch (run it; no key needed).
