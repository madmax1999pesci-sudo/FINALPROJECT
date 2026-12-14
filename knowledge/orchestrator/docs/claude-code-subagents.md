Source: https://code.claude.com/docs/en/sub-agents ; https://code.claude.com/docs/en/skills
Retrieved: 2026-12-14

# Claude Code subagents and skills

- Project agents live in `.claude/agents/` (scanned recursively); identity comes from the `name` field.
- Frontmatter: `name`, `description` (required); `tools` ("a comma-separated string such as `Read, Grep, Bash` or a YAML list"; omitted = inherit all), `model` (`sonnet`, `opus`, `haiku`, `fable`, a full model ID, or `inherit`), `skills` (YAML list, "The full content of each listed skill is injected into the subagent's context at startup"), `color`, `effort`, `maxTurns`, `memory`, and more.
- "The body becomes the system prompt that guides the subagent's behavior."
- Invoke with `@agent-<name>` or in plain language. Claude Code watches `.claude/agents/` and picks up changes "with no restart needed"; if an agent is not found, restart.
- Skills: `.claude/skills/<name>/SKILL.md`; "Only `description` is recommended"; keep it "under 500 lines".
- Parallelism: launch independent subagents in the same turn; each runs with its own context and model.
