Source: project convention (step 8 of the build guide) + https://code.claude.com/docs/en/skills
Retrieved: 2026-12-14

# Knowledge folder standard

```
knowledge/<agent-name>/
  README.md        what to read, in what order, and when
  docs/*.md        notes from official docs; first lines: "Source: <url>" and "Retrieved: <date>"
  examples/*       2-3 small, correct examples that were actually run; say how to run them
```
- Quote official text verbatim where precision matters; mark anything unverified.
- Never store secrets or real API responses containing personal data.
- When docs change, update the note and its Retrieved date.
