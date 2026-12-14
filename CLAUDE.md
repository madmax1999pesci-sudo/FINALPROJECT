# Market Mood: how this repository works

Market Mood is an installable PWA on Netlify: pick a stock and see today's 0 to 100 "mood" score with plain-English reasons, from the Finnhub API via Netlify Functions. Start with `docs/README.md`.

## The team
This repo is run by a team of expert subagents in `.claude/agents/` (roster: `docs/expert-roster.md`). Shared playbooks live in `.claude/skills/`; each agent's reference material lives in `knowledge/<agent>/`.

- **Talk to `orchestrator`** for anything that spans more than one area (`@agent-orchestrator ...`). It plans work in waves and **runs every expert whose inputs are ready in parallel**, waits only for real dependencies, and has experts **review each other** before accepting work.
- **Agents hand work to each other through the orchestrator**, never directly. Every expert ends its answer with *Changed*, *Decisions for the user*, and *Next*, and the orchestrator routes those to the right expert.
- You can still ask a single expert directly (for example `@agent-security-engineer`).
- `agent-builder` creates and improves agents, skills and knowledge folders.

## Rules for everyone (human or agent)
- Never put a secret in the repository, a prompt, a test or a log. `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` exist only as Netlify environment variables.
- Finnhub, Claude and GitHub are called only from Netlify Functions.
- Decisions go in `docs/decisions.md`. Push to `main` (decision D4).
- Read your knowledge folder before answering and prefer it over memory.
