# Market Mood: research index

**Idea, in one sentence:** pick a stock and see today's "market mood" for it: a 0 to 100 score with plain-English reasons, the latest company news and analyst views, in a phone-installable app.

**Data:** [Finnhub](https://finnhub.io) stock API (free plan, needs an API key).
**Platform:** Progressive Web App on Netlify: static front end plus Netlify Functions. No other servers.

This folder is the shared context for the expert agents in `.claude/agents/`. Read it before designing or building anything.

| File | Topic |
|---|---|
| [01-use-case-and-scoring.md](01-use-case-and-scoring.md) | The use case, the Finnhub endpoints and fields, and how the mood score is computed |
| [02-pwa-installability.md](02-pwa-installability.md) | What makes the app installable on iPhone and Android, and when a native wrapper would be needed |
| [03-architecture.md](03-architecture.md) | Static Netlify site, Netlify Functions and Supabase Auth: boxes, data flow, folders, env vars |
| [04-agent-console-and-security.md](04-agent-console-and-security.md) | The Agents page inside the app: chat, propose, Approve, commit, redeploy; and its security |
| [05-testing-and-accessibility.md](05-testing-and-accessibility.md) | How we test and what accessibility bar we hold |
| [build-plan.md](build-plan.md) | The waves that build the app (step 12) and the owner's manual setup checklist |
| [decisions.md](decisions.md) | Decision records D1 onwards |
| [sources.md](sources.md) | Every source, how it was read, and what could not be verified |

## Biggest findings

1. **The Finnhub key is a secret.** Unlike a no-key API, Finnhub must never be called from the browser. Every Finnhub call goes through a Netlify Function that adds the key from the `FINNHUB_API_KEY` environment variable. This also lets us cache responses and protect the free-plan rate limit.
2. **Netlify Functions are short-lived.** The Netlify CLI runs synchronous functions with a 30-second limit locally (`SYNCHRONOUS_FUNCTION_TIMEOUT = 30`) and background functions with 900 seconds. Agent replies must be short, bounded calls; long jobs are split into steps the browser drives.
3. **Install rules differ by platform.** Chrome/Android needs a manifest with `name`/`short_name`, 192 px and 512 px icons, `start_url`, `display`, served over HTTPS. iPhone has no install prompt: users use Safari, Share, Add to Home Screen, so the app shows a short how-to.
4. **Role must live in a protected table.** Supabase docs warn that `user_metadata` is user-editable and must never be used for authorization. The `super_admin` role goes in a `profiles` table that users cannot update.
5. **Not financial advice.** The score describes today's price action and sentiment; the UI says so on every score.
