Source: https://github.com/Finnhub-Stock-API/finnhub-go/tree/master/docs (official generated model docs) and https://github.com/Finnhub-Stock-API/finnhub-python/blob/master/finnhub/client.py
Retrieved: 2026-12-14

# Finnhub endpoints we use

Base URL in the official Python client: `https://api.finnhub.io/api/v1` (`API_URL`). `https://finnhub.io/api/v1` is used in Finnhub's own docs examples; either works.

| Client method | Path | Params |
|---|---|---|
| `quote` | `/quote` | `symbol` |
| `company_profile2` | `/stock/profile2` | `symbol` (or `isin`, `cusip`) |
| `symbol_lookup` | `/search` | `q` |
| `company_news` | `/company-news` | `symbol`, `from`, `to` (YYYY-MM-DD) |
| `recommendation_trends` | `/stock/recommendation` | `symbol` |
| `company_basic_financials` | `/stock/metric` | `symbol`, `metric` (`all`) |
| `market_status` | `/stock/market-status` | `exchange` (`US`) |
| `general_news` | `/news` | `category` (`general`), optional `minId` |

## Response fields (verbatim descriptions from the model docs)
**Quote:** `o` Open price of the day · `h` High price of the day · `l` Low price of the day · `c` Current price · `pc` Previous close price · `d` Change · `dp` Percent change · (`t` timestamp, present in responses).

**CompanyProfile2:** `country` · `currency` "Currency used in company filings." · `exchange` · `name` · `ticker` · `ipo` · `marketCapitalization` · `shareOutstanding` · `logo` · `phone` · `weburl` · `finnhubIndustry`.

**CompanyNews / MarketNews:** `category` · `datetime` "Published time in UNIX timestamp." · `headline` · `id` "can be used for minId params to get the latest news only" · `image` · `related` · `source` · `summary` · `url`.

**SymbolLookup:** `count`, `result[]` of `description`, `displaySymbol`, `symbol`, `type`.

**RecommendationTrend:** `symbol`, `period`, `strongBuy`, `buy`, `hold`, `sell`, `strongSell`.

**MarketStatus:** `exchange`, `timezone`, `session` (pre-market, regular, post-market, or null), `holiday`, `isOpen`, `t`.

**BasicFinancials:** `symbol`, `metricType`, `metric` (map, e.g. `52WeekHigh`, `52WeekLow`, `beta`), `series`.
