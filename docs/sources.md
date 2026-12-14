# Sources

Retrieved 2026-12-14. The research environment's network blocked several documentation sites, so where possible the **official source repositories** of those docs were read instead. Anything not verified is marked in the topic files.

| Source | How it was read | Used for |
|---|---|---|
| Finnhub docs, https://finnhub.io/docs/api | First read while `finnhub.io` was blocked, so the official clients were used: [finnhub-python client.py](https://github.com/Finnhub-Stock-API/finnhub-python/blob/master/finnhub/client.py), [finnhub-go model docs](https://github.com/Finnhub-Stock-API/finnhub-go/tree/master/docs), npm package `finnhub` 2.0.16. `finnhub.io` now loads (link check 2026-12-14); the docs site is the primary source from now on | endpoints, params, response fields, auth |
| Finnhub docs: Authentication and Rate Limits, https://finnhub.io/docs/api/rate-limit | Read directly after `finnhub.io` was allowed | 429 status, 30 calls/second cap, `token` / `X-Finnhub-Token`; per-minute free quota still to confirm on the dashboard |
| MDN, Making PWAs installable | [mdn/content source](https://github.com/mdn/content/blob/main/files/en-us/web/progressive_web_apps/guides/making_pwas_installable/index.md) | install requirements |
| MDN, Web app manifest; Using Service Workers | mdn/content source | manifest, SW lifecycle |
| Claude API: Messages, Models, Tool use, Streaming | https://platform.claude.com/docs/en/api/messages and sibling pages, read directly | request/response shapes, model IDs |
| GitHub REST: contents, git trees, commits, refs | [github/rest-api-description](https://github.com/github/rest-api-description) OpenAPI | atomic commit flow |
| GitHub fine-grained tokens | [github/docs source](https://github.com/github/docs/blob/main/content/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens.md) | token scoping, expiry |
| Supabase: managing user data, passwords, RLS | [supabase/supabase docs source](https://github.com/supabase/supabase/tree/master/apps/docs/content/guides) | profiles trigger, RLS, user_metadata warning |
| Netlify docs, https://docs.netlify.com | **Blocked.** Read npm packages `@netlify/functions` 7.0.0, `@netlify/blobs` 11.1.13, `netlify-cli` 27.29.0 | Blobs API, function templates, CLI timeouts |
| Netlify pricing and production time limits | **Not verified** (blocked) | confirm free-plan limits and production timeout |
