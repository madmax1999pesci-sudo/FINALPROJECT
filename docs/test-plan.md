# Test plan (Quinn)

Sources: docs/05-testing-and-accessibility.md, knowledge/software-architect/examples/api-contracts.md, docs/04 (security checklist), `.claude/skills/testing-playbook`. If a status code differs, docs/04 wins.

## Rules
- No automated test calls real Finnhub, Claude, GitHub or Supabase. `tests/helpers/netlify-env.mjs` replaces `globalThis.fetch` with a router that **throws on any unrouted URL**.
- No real secrets in tests: keys are obvious fakes (`test-finnhub-key-0000`, `sb_publishable_TESTKEY...`).
- A bug fix adds a test that failed before the fix.
- Node 22 note: `node --test tests/unit` (a bare directory) fails with `MODULE_NOT_FOUND`. Use globs: `node --test 'tests/unit/**/*.test.mjs' 'tests/functions/**/*.test.mjs'`. The `test` script must use the globs (the older docs text `node --test tests/unit tests/functions` does not work on Node 22).

## Layers and files
| Layer | File | Covers |
|---|---|---|
| Helper | `tests/helpers/netlify-env.mjs` | `setEnv` (fake `Netlify.env`), `installBlobs`/`blobs.reset()` (in-memory `globalThis.__MM_BLOBS__(store)` with `get(key,{type})`/`setJSON`/`delete`), `mockFetch(routes)` (URL pattern to fixture/Response/function, records calls, throws if unrouted), `finnhubRoutes()`, `loadFixture(name)`, `call(handler,url,{params,method,headers,body})` |
| Unit | `tests/unit/score.test.mjs` | `scoreMood` bands at 79/80, 59/60, 39/40, 19/20; clamps (move, gap, 0..100); `h == l`; missing metric/recommendation; newest analyst period; reasons max 4, sorted by impact, none under 1 point; `DISCLAIMER` text. `metric` is the flat map (`metric["52WeekHigh"]`), as in `src/shared/score.mjs` |
| Function | `tests/functions/stock.test.mjs` | 200 shape; uppercase; 400 `bad_symbol` (no upstream call); 404 on `c=0,t=0`; key only in `X-Finnhub-Token`, never URL/body/headers; timeout signal; cache hit makes no fetch; 429 empty cache -> 503 `rate_limited` + `Retry-After`; 429 after TTL -> `stale:true`; upstream body not echoed |
| Function | `tests/functions/search.test.mjs` | `{results:[{symbol,description,type}]}`; encoding; q empty/missing/over 40 chars -> 400; header-only key; cache; 429 handling |
| Function | `tests/functions/market.test.mjs` | `{isOpen,session,holiday,news[]}`; right upstream calls; header-only key; cache; 429 handling |
| Function | `tests/functions/config.test.mjs` | 200 + `Cache-Control: public, max-age=300`; allow-list: `sb_secret_`, `eyJ`, empty, wrong prefix, missing key, missing URL -> 500 `misconfigured`, value never echoed |
| Function (Sol) | `tests/functions/auth.test.mjs` | `lib/auth.mjs` fail-closed table (not mine) |
| Contract | `tests/functions/agents.contract.test.mjs` | `agents-list/chat/approve.mjs` (names from docs/03). Each describe is skipped until its file exists. Auth matrix on all three routes (401 with `WWW-Authenticate`, no upstream call for long token, 403 for role `user` even with `user_metadata.role=super_admin`, 503 `auth_unavailable`); `agents_disabled` after auth; chat input limits and invalid proposal -> `proposal:null`, nothing stored; approve: 400, 404 (unknown / expired / other user, same body), 422 `invalid_proposal` (hash mismatch), 422 `invalid_paths`, only `{proposalId}` honoured, GitHub fake receives tree (with `base_tree`) / commit (with `parents`) / PATCH ref `force:false`, message `agents(<agent>): <summary>`, proposal deleted after success, 409 `main_moved` keeps proposal, 502 `github_failed` without upstream body; no `public/agents.json` |
| Fixtures | `tests/fixtures/finnhub/*.json` | Penny's, shaped like the documented Finnhub responses |
| E2E | `tests/e2e/*.e2e.mjs` | wave 2, see below |

Contract assumptions Otto must meet or tell me to change: handler file names `agents-list.mjs`, `agents-chat.mjs`, `agents-approve.mjs` (docs/03); handlers are default exports `(request, context)`; env read through `Netlify.env.get`; proposals in Blobs store `agent-proposals` with the record shape in docs/03; GitHub calls go to `https://api.github.com/repos/<GITHUB_REPO>/git/...`; proposal expiry field `expiresAt` (ms epoch).

## Release gate (Quinn runs in wave 4)
1. `npm test` green (unit + functions), numbers reported (pass/fail/skipped).
2. `npm run e2e` green on all three projects, against a static server plus `page.route` mocks (or `npx netlify dev`, port 8888, for the final pass).
3. axe: zero serious or critical violations on every page, on both phones and desktop.
4. No secrets in `git diff` (`sk-ant-`, `ghp_`, `github_pat_`, `sb_secret_`, `eyJ` JWTs, 20-char Finnhub keys), `knowledge/security-engineer/examples/secret-scan.mjs`.
5. Security sign-off from Vera for any auth or commit change.
6. `GET /agents.json` is 404; no `public/agents.json`.

## E2E plan (wave 2)
Files `tests/e2e/<name>.e2e.mjs`, run by `npm run e2e` (`tests/e2e/**/*.e2e.mjs`).

Harness (`tests/e2e/helpers.mjs`): load Playwright with `createRequire(import.meta.url)('playwright')` (pre-installed under `/opt/node-tools`; if `require` cannot resolve it, set `NODE_PATH=/opt/node-tools/node_modules`). Serve `public/` with a tiny static server on a free port (no external network). Projects, run as a loop over `devices`:
- iPhone 13 (`devices['iPhone 13']`, WebKit if installed, else Chromium with that profile)
- Pixel 7 (`devices['Pixel 7']`, Chromium)
- Desktop Chromium 1280x800
Note: the testing-playbook says iPhone 15; the task fixed iPhone 13. Playwright's installed device list decides; I use whichever exists and record it.

Mocking: `context.route('**/api/**')` with fixtures from `tests/fixtures/finnhub` mapped to our API shapes (`/api/stock/AAPL`, `/api/search?q=`, `/api/market`, `/api/config`, `/api/agents*`). Supabase (`**/*.supabase.co/**`) fulfilled with fake users. GitHub is only reachable via the mocked `/api/agents/approve` response in the browser tests; the GitHub-level assertions live in the function contract tests. Any request not mocked and not on localhost is aborted and fails the test.

axe: no `@axe-core/playwright`; inject `node_modules/axe-core/axe.min.js` with `page.addScriptTag({ path })`, then `page.evaluate(() => axe.run())` and assert no violation with impact `serious` or `critical`. (`axe-core` must be a devDependency: Nova.)

Offline: `context.setOffline(true)` after the service worker is active and the page was visited once.

| Spec | Pages and flow |
|---|---|
| `watchlist.e2e.mjs` | `index.html`: add AAPL via search, appears in `mm.watchlist` localStorage, remove it, empty state; 44x44 touch targets; axe |
| `stock.e2e.mjs` | `stock.html?symbol=AAPL`: score, verdict word, up to 4 reasons, "For information only. Not financial advice.", "As of" time, closed-market label; 404 and 503 states; news headline `<img src=x onerror=alert(1)>` shows as text and no dialog fires; axe |
| `market.e2e.mjs` | market page: open/closed status and news; axe |
| `offline.e2e.mjs` | visit stock page, go offline, reload: cached data plus offline banner; unknown page falls back to `offline.html`; `/api/agents*`, `/api/config` never in Cache Storage |
| `pwa.e2e.mjs` | manifest fields, icons 192/512/maskable, `apple-touch-icon`, `theme-color` on every page, `sw.js` registers |
| `login.e2e.mjs` | `login.html`: labels, error linked by `aria-describedby`, same message for unknown email and wrong password, sign-up request has no `role`/`options.data`, `redirectTo` is the exact origin URL; axe |
| `agents.e2e.mjs` | signed out -> sent to login; as user -> "This page is for the site owner" (403); `503` -> "try again in a minute", no sign-out; as super_admin -> agent list; chat -> proposal with diff -> Approve -> mocked response shows commit link; agent reply with `<img src=x onerror=alert(1)>` is text; `GET /agents.json` is 404; Approve request body is exactly `{proposalId}`; axe |
| `security.e2e.mjs` | response headers on pages (CSP, nosniff, Referrer-Policy, Permissions-Policy); no inline script; no `sb_secret_`/`eyJ` in any served file |

Also on every page: no console errors, keyboard-only pass (skip link, visible focus), `prefers-reduced-motion` honoured.
