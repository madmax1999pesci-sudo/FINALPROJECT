Source: team decision based on docs/01-use-case-and-scoring.md and the @netlify/blobs README (npm @netlify/blobs 11.1.13)
Retrieved: 2026-12-14

# Caching

| Path | TTL | Why |
|---|---|---|
| `/quote`, `/stock/market-status` | 60 s | price moves; one minute is fresh enough for a mood score |
| `/company-news`, `/news` | 15 min | news cadence |
| `/search` | 1 h | symbol list barely changes |
| `/stock/recommendation` | 12 h | updated monthly |
| `/stock/profile2`, `/stock/metric` | 24 h | slow-moving |

Store: `getStore("finnhub-cache")` from `@netlify/blobs`; value `{ at, data }`. On 429 or upstream error, return the cached value with `stale: true` so the UI can say "Showing data from 10:42".
