Sources: knowledge/netlify-engineer/docs/*, knowledge/finnhub-integrator/docs/auth-and-limits.md, knowledge/agent-console-engineer/docs/*, MDN installability (see those files for URLs)
Retrieved: 2026-12-14

# Constraints that shape the architecture

| Constraint | Value | Consequence |
|---|---|---|
| Finnhub needs a key | `token` / `X-Finnhub-Token` | all Finnhub calls server-side |
| Finnhub limits | 429 over plan limit; 30 calls/s cap; free per-minute quota on dashboard | cache in Blobs, stale fallback |
| Function time | CLI 30 s sync, 900 s background | bounded calls, < 25 s |
| Free plan | no site password | Supabase login + role |
| PWA install | manifest + 192/512 icons + HTTPS | static files in `public/` |
| iOS | no install prompt | in-app hint |
| Claude output | bounded `max_tokens` | one call per chat turn |
| GitHub | atomic tree/commit/ref; `force: false` | conflicts fail safely |
