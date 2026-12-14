# Market Mood

Installable PWA on Netlify: pick a stock, see today's 0 to 100 mood score. Start with `docs/README.md`.

## Deploy (short stub; Nova completes it)
- Build: `npm run build` (first runs `scripts/check-headers.mjs`, which fails on purpose until `SUPABASE_PROJECT_REF` in `public/_headers` is replaced with your project ref; set `MM_ALLOW_PLACEHOLDER=1` only for local tests).
- Local: `npx netlify dev` on http://localhost:8888.
- Environment variables (Netlify, never in the repo): `FINNHUB_API_KEY`*, `ANTHROPIC_API_KEY`*, `GITHUB_TOKEN`* (*mark Contains secret values), `GITHUB_REPO`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (must start `sb_publishable_`), `AGENTS_ENABLED`.
