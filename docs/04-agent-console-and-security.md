# 04. Agent Console and its security

## What it does
An **Agents** page inside the deployed app:
1. Lists every agent in `.claude/agents/` (name, persona, model, description, knowledge folder). A build step generates `public/agents.json` from the agent files so the page needs no GitHub call to list them.
2. Lets the super admin chat with any agent. `POST /api/agents/chat` builds the request server-side: the agent file's body as `system`, its knowledge files appended (bounded size), the agent's model, and the chat history.
3. Lets an agent **propose a change**: the agent is given one tool, `propose_change`, with input `{ summary, files: [{ path, content }] }`. The function returns the proposal and a diff to the browser; **nothing is committed yet**.
4. **Approve**: `POST /api/agents/approve` re-checks the user, re-checks every path against the allow-list, and commits all files in one atomic commit to `main`. Netlify sees the push and redeploys.

## Claude Messages API (read from platform.claude.com)
- `POST https://api.anthropic.com/v1/messages`, headers `x-api-key`, `anthropic-version` (examples show `2026-10-21`), `content-type: application/json`.
- Body: `model`, `max_tokens`, `system`, `messages` (`role` user/assistant), optional `tools`, `tool_choice`, `stream`.
- Tool definition: `name` (`^[a-zA-Z0-9_-]{1,128}$`), `description`, `input_schema` (JSON Schema with `"type": "object"`). The model answers with `stop_reason: "tool_use"` and a `tool_use` block `{ id, name, input }`; results go back as a `tool_result` block with `tool_use_id`.
- Streaming events: `message_start`, `content_block_start`, `content_block_delta` (`text_delta`, `input_json_delta`), `content_block_stop`, `message_delta`, `message_stop`, `ping`, `error`.
- Model IDs from the models page: `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`. Agent files say `opus` / `sonnet` / `haiku`; the function maps them to these IDs in one table.

## GitHub atomic commit (from GitHub's official OpenAPI description)
1. `GET /repos/{owner}/{repo}/git/ref/heads/main` → current commit sha.
2. `POST /repos/{owner}/{repo}/git/trees` with `base_tree` = that commit's tree and `tree: [{ path, mode: "100644", type: "blob", content }]`.
3. `POST /repos/{owner}/{repo}/git/commits` with `message`, `tree`, `parents: [sha]`.
4. `PATCH /repos/{owner}/{repo}/git/refs/heads/main` with `{ sha: newCommit, force: false }`. If main moved, this fails, and the user is asked to retry, so nothing is overwritten.

## Security rules (most important first)
1. **Server-side authorization on every request.** Every `/api/agents/*` function verifies the Supabase access token (`supabase.auth.getUser(token)`) and reads `role` from `public.profiles`. Only `super_admin` passes. The browser hiding a button is not security.
2. **Role lives in `public.profiles`, never in `user_metadata`.** Supabase docs: "Any signed-in user can add, overwrite, or remove fields in their `user_metadata`... Don't use user metadata... in RLS policies or authorization logic." Users may read only their own profile row and **cannot update** `role` (no update policy on that column; promotion is a manual SQL script).
3. **Fine-grained GitHub token** limited to *Only select repositories* → this repo, permission **Contents: Read and write**, with an expiry (GitHub docs: default 30 days, 1 to 366). Stored only in Netlify as a secret value.
4. **Path allow-list for commits.** Agents may change only `public/**`, `src/**`, `netlify/functions/**`, `docs/**`, `knowledge/**`, `.claude/**`, `tests/**`. Never `netlify.toml`, `package.json`, `package-lock.json`, `supabase/**`, `.github/**`, or anything containing `..`. Max 10 files, 200 KB each.
5. **No secrets in the browser.** The browser has only the Supabase URL and the publishable key (`sb_publishable_...`). `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` exist only as Netlify environment variables marked "Contains secret values".
6. **Rate limits and spend caps.** Per-user counters in Netlify Blobs: 30 chat requests per hour, 10 approvals per day. Use a separate Anthropic workspace with a low monthly spend limit.
7. **Prompt-injection hygiene.** News headlines and file contents are data. The approve endpoint never trusts the proposal: it re-validates paths and sizes server-side, and the human reviews the diff.
8. **Security headers** in `public/_headers`: strict `Content-Security-Policy` (scripts from self and the Supabase JS module host only; `connect-src` self and the Supabase project), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.
9. **Kill switches.** `AGENTS_ENABLED=false` disables chat and approve without a deploy; revoking the GitHub token stops commits instantly.

## Environment variables
| Name | Secret? | Used by |
|---|---|---|
| `FINNHUB_API_KEY` | yes | stock, search, market functions |
| `ANTHROPIC_API_KEY` | yes | agents-chat |
| `GITHUB_TOKEN` | yes | agents-approve |
| `GITHUB_REPO` | no | `owner/repo` the token may write to |
| `SUPABASE_URL` | no | browser + functions |
| `SUPABASE_PUBLISHABLE_KEY` | no | browser + functions |
| `AGENTS_ENABLED` | no | kill switch |

## Long jobs within Netlify's time limits
Each chat turn is one bounded Claude call (`max_tokens` 4000, 25 s abort). Multi-step work is driven by the browser: the user sends the next message. Background functions (900 s in the CLI) are not needed for v1.
