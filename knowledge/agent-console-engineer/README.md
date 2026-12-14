# Knowledge: agent-console-engineer (Otto)

Read in this order:
1. `docs/claude-messages-api.md`: request/response, tool use, streaming, model IDs (before any chat code).
2. `docs/github-git-data-api.md`: the atomic commit flow and token scope (before any Approve code).
3. `examples/claude-tool-call.mjs`: request builder + tool_use parser (run with `node`).
4. `examples/github-atomic-commit.mjs`: atomic commit against a fake GitHub (run with `node`).
Also: `.claude/skills/agent-console-protocol`, `knowledge/security-engineer/examples/path-allowlist.mjs`.
