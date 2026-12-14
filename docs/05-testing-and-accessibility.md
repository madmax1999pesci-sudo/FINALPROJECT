# 05. Testing and accessibility

## Test layers
| Layer | Tool | What |
|---|---|---|
| Unit | `node --test` | mood score (every band edge, missing data, `h == l`), path allow-list, model mapping, diff builder |
| Function | `node --test` with a mocked `fetch` | stock/search/market functions with fake Finnhub responses, 429 handling, caching; agents functions with fake Supabase and fake GitHub |
| End to end | Playwright (Chromium, plus an iPhone and a Pixel device profile) | watchlist add/remove, stock detail renders reasons, offline mode with service worker, Agents page denies non-admins, full Approve flow against a mocked GitHub |
| Live smoke (manual, after deploy) | browser | one real Finnhub call, install on a real phone |

Never call real Finnhub, Claude or GitHub from automated tests: use fixtures recorded from the documented field shapes.

## Accessibility bar (WCAG 2.2 AA)
- Text contrast at least 4.5:1 (3:1 for large text), including text on glass/blur backgrounds.
- The score is never colour-only: number + verdict word + reasons list.
- All controls reachable by keyboard, visible focus ring, 44 × 44 pt minimum touch targets (Apple HIG).
- `aria-live="polite"` for the score update and for the agent chat transcript.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- Automated scans with `@axe-core/playwright` on every page in the e2e suite.
