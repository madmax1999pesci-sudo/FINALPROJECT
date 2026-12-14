---
name: agent-console-protocol
description: The Agent Console contract - agents.json, chat request/response, model mapping, the propose_change tool, diff display, and the atomic GitHub commit on Approve.
---
# Agent Console protocol

- **Listing:** `npm run build` runs `scripts/build-agents.mjs`, which reads `.claude/agents/*.md` frontmatter and writes `public/agents.json`: `[{ name, persona, model, description, knowledge }]`. No secrets.
- **Model map:** `opus → claude-opus-5-5`, `sonnet → claude-sonnet-5-5`, `haiku → claude-haiku-5-5` (platform.claude.com models page).
- **Chat** `POST /api/agents/chat` body `{ agent, messages: [{role, content}] }` with `Authorization: Bearer <supabase access token>`. Server: auth + role check → load agent body as `system` + knowledge files (cap 60 KB) → Messages API with `max_tokens: 4000`, `anthropic-version` header, one tool `propose_change` → returns `{ reply, proposal? }`.
- **Tool** `propose_change`: `input_schema { summary: string, files: [{ path: string, content: string }] }` (full new file content, not patches).
- **Proposal** is shown as a unified diff against the current file from GitHub (`GET /repos/{o}/{r}/contents/{path}`); nothing is written.
- **Approve** `POST /api/agents/approve` `{ agent, summary, files }`: auth + role → allow-list check → atomic commit: get `heads/main` ref → create tree with `base_tree` → create commit with `parents` → `PATCH` ref with `force: false`. Commit message `agents(<agent>): <summary>`. Returns `{ commitSha, url }`.
- If the ref moved (422/409), return 409 "main changed, re-propose".
