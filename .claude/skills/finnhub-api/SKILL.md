---
name: finnhub-api
description: How Market Mood calls the Finnhub stock API - base URL, header auth, the endpoints and fields we use, caching TTLs, 429 and error handling. Use for any Finnhub work.
---
# How we call Finnhub

- Base URL `https://finnhub.io/api/v1`. Auth header `X-Finnhub-Token: <FINNHUB_API_KEY>` (docs also allow `token=` query; we use the header so keys stay out of URLs and logs).
- **Only from Netlify Functions.** The browser calls our own `/api/stock/:symbol`, `/api/search?q=`, `/api/market`.
- Endpoints and fields (see `docs/01-use-case-and-scoring.md`):
  - `/quote?symbol=` → `c d dp h l o pc t`
  - `/stock/profile2?symbol=` → `name ticker exchange currency logo weburl finnhubIndustry marketCapitalization`
  - `/search?q=` → `result[]: symbol displaySymbol description type`
  - `/company-news?symbol=&from=YYYY-MM-DD&to=YYYY-MM-DD` → `headline summary source url image datetime id`
  - `/stock/recommendation?symbol=` → `[{period strongBuy buy hold sell strongSell}]` newest first
  - `/stock/metric?symbol=&metric=all` → `metric["52WeekHigh"] metric["52WeekLow"] metric.beta`
  - `/stock/market-status?exchange=US` → `isOpen session holiday timezone t`
  - `/news?category=general` → news fields
- **Cache** in Netlify Blobs store `finnhub-cache`, key `<endpoint>:<params>`: quote 60 s, market-status 60 s, search 1 h, news 15 min, recommendation 12 h, profile and metric 24 h.
- **Limits:** HTTP 429 when over plan limit; extra hard cap of 30 calls/second. On 429: serve the cached value if any (flag `stale: true`), else return 503 with `Retry-After`.
- 10-second timeout per call (`AbortSignal.timeout(10000)`).
- Unknown symbol: `/quote` returns zeros (`c: 0, t: 0`); treat `c === 0 && t === 0` as "not found" (404).
- Never pass user input unvalidated into the URL; always `encodeURIComponent`.
