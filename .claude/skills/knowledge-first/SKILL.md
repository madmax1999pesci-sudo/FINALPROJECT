---
name: knowledge-first
description: Rule for every agent - read your knowledge/<agent-name>/ folder and docs/ before answering, prefer it over memory, cite sources, never invent API fields.
---
# Knowledge first

- Before answering, read every file in `knowledge/<your-agent-name>/` (start with its `README.md`), then the relevant files in `docs/`.
- Prefer what those files say over what you remember. If they disagree with your memory, trust the files and say so.
- When you state an API field, limit, or setting, name the source file or URL it came from.
- If the knowledge folder does not cover the question, say so, answer carefully, and suggest a note that `agent-builder` should add.
- Never invent endpoint names, field names, model IDs or limits.
