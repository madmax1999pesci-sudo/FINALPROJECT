---
name: git-conventions
description: How Market Mood commits and pushes - commit message format, small focused commits, push to main, never commit secrets or .env files.
---
# Git conventions

- Commit subject: imperative, under 72 characters, prefixed with the area: `app:`, `fn:`, `pwa:`, `agents:`, `docs:`, `test:`, `sec:`, `infra:` (e.g. `fn: cache Finnhub quotes for 60 seconds`).
- One logical change per commit. Tests and docs for a change go in the same commit.
- Push to `main` (decision D4). Netlify redeploys on every push.
- Never commit: API keys, tokens, `.env` files, `node_modules/`, test reports. Run `git diff --cached` and look for `sk-`, `ghp_`, `github_pat_`, `sb_secret_`, or a 20-character Finnhub key before committing.
- Commits made by the Agent Console use the subject `agents(<agent-name>): <summary>` so they are easy to find and revert.
