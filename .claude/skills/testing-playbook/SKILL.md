---
name: testing-playbook
description: How Market Mood is tested - node --test unit and function tests with mocked fetch, Playwright e2e on phone viewports, fixtures, offline tests and the release gate.
---
# Testing playbook

- `npm test` runs `node --test tests/unit tests/functions`. No network: mock `globalThis.fetch` and use fixtures in `tests/fixtures/` shaped exactly like the documented Finnhub, Claude and GitHub responses.
- `npm run e2e` runs Playwright (`--trace off` by default) against `netlify dev` or a static server with mocked `/api/*` routes via `page.route`. Projects: Desktop Chromium, iPhone 15, Pixel 7.
- Must-have e2e: add/remove watchlist; stock page shows score, verdict, reasons, disclaimer; offline reload shows cached data and banner; non-admin sees "no access" on Agents; admin chat → proposal diff → Approve → mocked GitHub receives tree/commit/ref calls.
- Every bug fix adds a test that failed before the fix.
- **Release gate:** unit + function + e2e green, axe zero serious/critical, no secrets in `git diff`, security-engineer sign-off for auth/commit changes.
