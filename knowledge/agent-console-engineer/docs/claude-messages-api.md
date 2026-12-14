Source: https://platform.claude.com/docs/en/api/messages ; https://platform.claude.com/docs/en/about-claude/models/overview ; https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview ; https://platform.claude.com/docs/en/build-with-claude/streaming
Retrieved: 2026-12-14

# Claude Messages API

- `POST https://api.anthropic.com/v1/messages`; headers `x-api-key`, `anthropic-version` (docs examples: `2026-10-21`), `content-type: application/json`.
- Body: `model`, `max_tokens`, `messages` (roles `user`/`assistant`; content string or block array), optional `system` (string or text blocks), `tools`, `tool_choice` (`auto`, `any`, `tool`, `none`), `stream`, `stop_sequences`.
- Response: `id`, `type`, `role`, `content[]`, `model`, `stop_reason`, `usage` (`input_tokens`, `output_tokens`, cache fields).
- `stop_reason`: `end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `refusal`, `model_context_window_exceeded`.
- Tools: `name` matches `^[a-zA-Z0-9_-]{1,128}$`, `description`, `input_schema` (`type: "object"`). Response block `{ type: "tool_use", id, name, input }`; reply with `{ type: "tool_result", tool_use_id, content, is_error? }` in a `user` message.
- Streaming (`stream: true`) SSE events: `message_start`, `content_block_start`, `content_block_delta` (`text_delta`, `input_json_delta` with `partial_json`), `content_block_stop`, `message_delta`, `message_stop`, `ping`, `error`.
- Models (IDs are pinned snapshots): `claude-opus-5-5` ($4/$20 per MTok), `claude-sonnet-5-5` ($2/$10), `claude-haiku-5-5` (from $0.10/$0.50). Context 1M tokens; max output 128K.
- Our use: no streaming in v1 (single bounded call, `max_tokens: 4000`, abort at 25 s to stay inside the function time limit).
