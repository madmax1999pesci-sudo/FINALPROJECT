Source: https://finnhub.io/docs/api/authentication and https://finnhub.io/docs/api/rate-limit
Retrieved: 2026-12-14

# Authentication and rate limits

- Verbatim: "All GET request require a token parameter `token=apiKey` in the URL or a header `X-Finnhub-Token : apiKey`." The Go client example uses `cfg.AddDefaultHeader("X-Finnhub-Token", "<token>")`.
- We use the **header**, from Netlify Functions only. A request without a key returns **401** (checked 2026-12-14).
- Verbatim: "If your limit is exceeded, you will receive a response with status code 429. On top of all plan's limit, there is a 30 API calls/ second limit."
- The free plan's per-minute quota is on the pricing page/dashboard (commonly 60/minute): **check the dashboard** for your account.
- Unknown symbols: `/quote` returns all zeros; treat `c === 0 && t === 0` as not found.
