# Worked example: decision record

**D8: Cache Finnhub responses in Netlify Blobs** (2026-12-14, accepted)
- Context: the free plan has a per-minute quota and a 30 calls/second cap; one stock page costs up to 5 calls.
- Decision: cache per endpoint with TTLs (quote 60 s ... profile 24 h); serve stale on 429.
- Consequences: data can be up to 60 s old (shown as "as of" time); fewer 429s; Blobs usage stays tiny.
- Alternatives rejected: browser-only cache (key would be exposed), no cache (429s at a handful of users).
