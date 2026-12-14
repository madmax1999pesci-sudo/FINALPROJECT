---
name: team-workflow
description: How the Market Mood agent team works together - waves, parallel experts, hand-offs through the orchestrator, peer review and definition of done. Use for any multi-agent task.
---
# Team workflow

1. **One lead.** The user talks to `orchestrator`. Experts never call each other directly; every hand-off goes through the orchestrator, which passes outputs on verbatim (file paths, decisions, open questions).
2. **Waves.** The orchestrator splits work into waves. In each wave it launches **every** expert whose inputs are ready, at the same time. It only waits when an expert needs another expert's output.
3. **Inputs and outputs are files.** An expert writes its result to the repository (code, docs, tests) and ends with a short report: what changed (paths), decisions made, open questions for the user, and what the next expert needs.
4. **Peer review.** Before work is accepted, the orchestrator has at least one other expert review it (security reviews anything with secrets, auth or commits; QA reviews anything with behaviour; Wren and Sable review anything visible; accessibility-tester reviews UI). Reviews also run in parallel.
5. **Decisions belong to the user.** When an expert hits a choice that changes product, cost or security, it records options in its report; the orchestrator collects them into one list for the user. Accepted decisions go in `docs/decisions.md`.
6. **Definition of done:** code runs locally, tests pass (`npm test`), docs updated, no secrets in the diff, reviewed by a peer, pushed to `main`.
