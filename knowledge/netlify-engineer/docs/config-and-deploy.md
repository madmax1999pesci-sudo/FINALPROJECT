Source: Netlify CLI templates/README (npm netlify-cli 27.29.0), project decisions docs/decisions.md
Retrieved: 2026-12-14

# Config and deploy

- `netlify.toml`: `[build] command, publish, functions`; `[functions] node_bundler = "esbuild"`; `[dev] port = 8888`.
- Headers: `public/_headers`, lines `/*` followed by indented `Header-Name: value`.
- Local: `npx netlify dev` → http://localhost:8888 (functions + static + env from the linked site).
- Env vars for Market Mood: `FINNHUB_API_KEY`*, `ANTHROPIC_API_KEY`*, `GITHUB_TOKEN`* (secret), `GITHUB_REPO`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `AGENTS_ENABLED`.
- Free plan (decision D5); site password protection is a paid feature per the project guide: we use Supabase login instead.
- After adding env vars: **Deploys → Trigger deploy** so functions pick them up.
