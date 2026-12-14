# Decision records

| # | Date | Decision | Why |
|---|---|---|---|
| D1 | 2026-12-14 | Market Mood is a PWA on Netlify: static front end + Netlify Functions, no other servers. | Simplest stack that keeps all secrets server-side. |
| D2 | 2026-12-14 | Data source: Finnhub REST API, called **only** from Netlify Functions with `FINNHUB_API_KEY` in the `X-Finnhub-Token` header. | Finnhub requires a key; the key must never reach the browser. |
| D3 | 2026-12-14 | No buy/sell advice. The mood score describes today's price action and analyst sentiment, with a "not financial advice" note on every score, and links out to the company's investor-relations site and SEC filings for depth. | Same spirit as Beach Day linking to the NWS instead of predicting rip currents. |
| D4 | 2026-12-14 | Approve commits **straight to `main`**; Netlify redeploys from `main`. | Simple loop for a one-person project; the human reviews every diff. |
| D5 | 2026-12-14 | Stay on the **Netlify Free plan** for now; no paid site password. Access control comes from Supabase login + `super_admin` role (step 11). | Cost. |
| D6 | 2026-12-14 | GitHub access through a **fine-grained personal access token**: this repository only, Contents read and write, with an expiry. | Smallest possible blast radius. |
| D7 | 2026-12-14 | App name: **Market Mood**. | Chosen by the owner. |
