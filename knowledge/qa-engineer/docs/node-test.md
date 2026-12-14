Source: https://nodejs.org/api/test.html (Node.js built-in test runner, Node 22)
Retrieved: 2026-12-14

# node:test

- `import { test } from "node:test"; import assert from "node:assert/strict";`
- `node --test tests/unit tests/functions` runs every `*.test.mjs`.
- Mock fetch per test: `t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(fixture)))`, restored automatically after the test.
