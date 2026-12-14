Source: https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html (read from github.com/OWASP/CheatSheetSeries)
Retrieved: 2026-12-14

# OWASP: LLM and agent defenses that apply to the Agent Console

- **Human in the loop (verbatim):** "Require human approval for consequential tool actions before execution... The execution component must verify approval for the exact action." → Approve commits exactly the files shown in the diff; the approve function re-validates them.
- **Approval fatigue (verbatim):** "People who are prompted to approve every action develop _user fatigue_ and start approving without reading." → Only commits need Approve; chat does not.
- **Agent-specific defenses (verbatim list):** "Validate tool calls against user permissions and session context · Implement tool-specific parameter validation · Restrict tool access based on principle of least privilege." → One tool only (`propose_change`), path allow-list, size caps, super_admin check.
- **Server-side enforcement (verbatim):** "A control that runs only in the browser is advisory... Enforce authorization and input limits in server-side code."
- **Indirect prompt injection:** stock news headlines and file contents fed to an agent are untrusted data. Never let them trigger a commit without human review.
