---
name: agent-console-protocol
description: The Agent Console contract - the gated GET /api/agents list, chat request/response, model mapping, the propose_change tool, diff display, and the atomic GitHub commit on Approve.
---
# Agent Console protocol

- **Listing:** gated `GET /api/agents` (Bearer token, `requireSuperAdmin` first) returns `{ agents: [{ name, persona, model, description, knowledge }] }`. `npm run build` runs `scripts/build-agents.mjs`, which reads `.claude/agents/*.md` and writes the list **outside `public/`** (or bundled with the function, e.g. via `included_files`), read only by the function. There is **no `public/agents.json`**; `GET /agents.json` must be 404 (docs/04). No secrets.
- **Model map:** `opus → claude-opus-5-5`, `sonnet → claude-sonnet-5-5`, `haiku → claude-haiku-5-5` (platform.claude.com models page).
- **Chat** `POST /api/agents/chat` body `{ agent, messages: [{role, content}] }` with `Authorization: Bearer <supabase access token>`. Server: auth + role check → load agent body as `system` + knowledge files (cap 60 KB) → Messages API with `max_tokens: 4000`, `anthropic-version` header, one tool `propose_change` → returns `{ reply, proposal? }` where `proposal = { proposalId, summary, files, diff }`. The server stores the proposal in **Netlify Blobs** with the **SHA-256 of each file's content** at chat time, keyed by `proposalId` and the user id.
- **Tool** `propose_change`: `input_schema { summary: string, files: [{ path: string, content: string }] }` (full new file content, not patches).
- **Proposal** is shown as a unified diff against the current file from GitHub (`GET /repos/{o}/{r}/contents/{path}`); nothing is written.
- **Approve** `POST /api/agents/approve` takes only `{ proposalId }`, never files from the browser. Server: auth + role → load the stored proposal (must belong to this user; verify the SHA-256 of the stored files) → re-check allow-list, paths and sizes → atomic commit: get `heads/main` ref → create tree with `base_tree` → create commit with `parents` → `PATCH` ref with `force: false`. Commit message `agents(<agent>): <summary>`. Returns `{ commitSha, url }`.
- If the ref moved (422/409), return 409 "main changed, re-propose".
- **Rendering:** agent replies, file contents and diffs are untrusted; the browser renders them with `textContent`, never `innerHTML` (docs/04, rule 8; test: `<img src=x onerror=alert(1)>` shows as text).
