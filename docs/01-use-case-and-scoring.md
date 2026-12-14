# 01. Use case and the mood score

## Who uses it and why
A student or casual investor keeps a short watchlist (for example AAPL, MSFT, TSLA). They open the app on their phone and want one answer per stock: **"how is this stock doing today, and why?"** They do not want charts full of indicators.

Screens:
1. **Watchlist**: search a symbol, add or remove it (saved in `localStorage`, works offline).
2. **Stock detail**: today's mood score 0 to 100, a verdict word, the top reasons, price and change, day range, 52-week range, analyst recommendation trend, and the latest company news.
3. **Market**: is the US market open (pre-market, regular, post-market, closed, holiday) plus general market news.

## Finnhub API facts
Base URL: `https://finnhub.io/api/v1` (source: official finnhub-python client, `API_URL = "https://api.finnhub.io/api/v1"`; both hosts are used by Finnhub, we use `finnhub.io/api/v1`).
Auth: the key is sent as the `token` query parameter (finnhub-python sets `session.params["token"] = api_key`; finnhub-js does `{ ...params, token: this.apiKey }`). Verified on https://finnhub.io/docs/api (Authentication): "All GET request require a token parameter `token=apiKey` in the URL or a header `X-Finnhub-Token : apiKey`." We use the header from the server so the key never appears in logged URLs.

| Endpoint | Params | Fields we use (from the official finnhub-go model docs) |
|---|---|---|
| `GET /quote` | `symbol` | `c` current price, `d` change, `dp` percent change, `h` high of day, `l` low of day, `o` open, `pc` previous close, `t` timestamp |
| `GET /stock/profile2` | `symbol` | `name`, `ticker`, `exchange`, `currency`, `country`, `logo`, `weburl`, `finnhubIndustry`, `marketCapitalization`, `ipo` |
| `GET /search` | `q` | `count`, `result[]` with `symbol`, `displaySymbol`, `description`, `type` |
| `GET /company-news` | `symbol`, `from`, `to` (YYYY-MM-DD) | `headline`, `summary`, `source`, `url`, `image`, `datetime` (UNIX), `id`, `related` |
| `GET /stock/recommendation` | `symbol` | per `period`: `strongBuy`, `buy`, `hold`, `sell`, `strongSell` |
| `GET /stock/metric` | `symbol`, `metric=all` | `metric` map; we use `52WeekHigh`, `52WeekLow`, `beta` when present |
| `GET /stock/market-status` | `exchange=US` | `isOpen`, `session` (`pre-market`, `regular`, `post-market` or null), `holiday`, `timezone`, `t` |
| `GET /news` | `category=general` | same fields as company news |

### Free plan limits
Verified on https://finnhub.io/docs/api/rate-limit: "If your limit is exceeded, you will receive a response with status code 429. On top of all plan's limit, there is a 30 API calls/ second limit." The free plan's per-minute quota (commonly published as **60 calls/minute**) is shown on the pricing page and dashboard but was not in the page text we could read: **check your dashboard**. Design consequence: one stock detail view costs up to 5 calls, so the server caches every response (quote 60 s, profile 24 h, metric 24 h, recommendation 12 h, news 15 min) in Netlify Blobs and the browser debounces search.

## The mood score (0 to 100)
Start at **50** (neutral) and add or subtract bounded points. Every adjustment produces one human-readable reason, so the UI can show "why".

| Signal | Source fields | Points | Reason text example |
|---|---|---|---|
| Today's move | `dp` | `clamp(dp * 6, -30, +30)` | "Up 2.1% today" |
| Where it trades in today's range | `(c - l) / (h - l)` | `(pos - 0.5) * 20` → -10 to +10 | "Trading near today's high" |
| Gap at the open | `(o - pc) / pc * 100` | `clamp(gap * 2, -5, +5)` | "Opened 1.2% above yesterday's close" |
| 52-week position | `(c - 52WeekLow) / (52WeekHigh - 52WeekLow)` | `(pos - 0.5) * 10` → -5 to +5 | "Within 5% of its 52-week high" |
| Analyst trend (latest period) | `(2*strongBuy + buy - sell - 2*strongSell) / total` | `clamp(x * 10, -10, +10)` | "Most analysts rate it Buy" |

Final score: `round(clamp(total, 0, 100))`.

| Score | Verdict | Colour meaning |
|---|---|---|
| 80 to 100 | **Strong day** | green |
| 60 to 79 | **Good day** | light green |
| 40 to 59 | **Flat** | neutral grey |
| 20 to 39 | **Weak day** | orange |
| 0 to 19 | **Rough day** | red |

Rules:
- If `h == l` (no trading yet, or data missing), skip the range term and say "No trading range yet today".
- If the market is closed, label the score "As of last close" using the quote timestamp `t`.
- Missing metric or recommendation data simply skips that term; never invent numbers.
- Every score shows: "For information only. Not financial advice."
- Colour is never the only signal: the verdict word and the number are always shown.
