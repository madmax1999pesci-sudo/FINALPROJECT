Source: https://playwright.dev/docs/test-configuration , /docs/mock , /docs/emulation , /docs/accessibility-testing (read from github.com/microsoft/playwright docs/src)
Retrieved: 2026-12-14

# Playwright

- Projects per device: `projects: [{ name: 'iPhone', use: { ...devices['iPhone 13'] } }, ...]`; emulation sets viewport, user agent, `deviceScaleFactor`, `isMobile`, `hasTouch`.
- Mock APIs (verbatim example): `await page.route('*/**/api/v1/fruits', async route => { await route.fulfill({ json }); });`. We mock `/api/stock/*`, `/api/agents/*` this way: no real Finnhub/Claude/GitHub.
- Offline: `await context.setOffline(true)`.
- Accessibility (verbatim): `import AxeBuilder from '@axe-core/playwright'; ... const accessibilityScanResults = await new AxeBuilder({ page }).analyze(); expect(accessibilityScanResults.violations).toEqual([]);`.
- Run with `--trace off` by default; `--trace on` only to debug a failure.
