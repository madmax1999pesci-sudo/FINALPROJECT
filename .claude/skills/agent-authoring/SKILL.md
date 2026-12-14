---
name: agent-authoring
description: How to write or improve a Market Mood agent, skill or knowledge folder - file format, frontmatter fields, the Before you answer section, knowledge layout.
---
# Agent authoring

- Agent: `.claude/agents/<name>.md`. Frontmatter: `name` (lowercase-hyphen, no `:`), `description` (when to delegate), `tools` (comma list; omit to inherit all), `model` (`opus`/`sonnet`/`haiku`/`inherit`), `skills` (YAML list, preloaded in full), optional `color`. Body = the agent's system prompt (source: code.claude.com/docs/en/sub-agents).
- Body sections: persona line, Mission, Responsibilities, Rules, Hand-offs, Output format, **Before you answer**.
- Skill: `.claude/skills/<name>/SKILL.md`, frontmatter `name` + `description` (what and when), body under 500 lines (source: code.claude.com/docs/en/skills).
- Knowledge: `knowledge/<agent>/README.md` (what to read when), `docs/*.md` (each starts with `Source:` URL and `Retrieved:` date), `examples/` (small code that was run; say how).
- After changing an agent, update `docs/expert-roster.md` and `docs/agent-brains.md`, and redeploy: `npm run build` regenerates `netlify/functions/lib/agents-data.generated.mjs` (outside `public/`, git-ignored, bundled into the function), which only the gated `GET /api/agents` serves. There is no public agents.json.
