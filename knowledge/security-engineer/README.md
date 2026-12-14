# Knowledge: security-engineer (Vera)

Read in this order:
1. `docs/owasp-agents-and-llm.md`: human-in-the-loop, tool validation, server-side enforcement (before reviewing the Agent Console).
2. `docs/secrets-and-tokens.md`: OWASP secrets management + GitHub fine-grained tokens (before anything with keys).
3. `docs/supabase-roles.md`: why the role lives in `profiles`, never `user_metadata`.
4. `docs/headers-and-csp.md`: the headers we ship.
5. `examples/path-allowlist.mjs` and `examples/secret-scan.mjs`: run them with `node`.
Also read the repo's `docs/04-agent-console-and-security.md`.
