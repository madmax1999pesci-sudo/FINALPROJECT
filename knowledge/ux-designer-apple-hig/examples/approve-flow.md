# Worked example: Agent Console flow

1. **Pick an agent** (card: name, role, model, one-line personality).
2. **Chat.** Composer label: "Message Penny". Send button: "Send".
3. **Proposal card** appears in the transcript: summary, files changed (count), [Review Changes].
4. **Review sheet**: unified diff per file, additions/deletions marked with +/− and colour, file path headings. Buttons: [Approve and Deploy] (primary), [Discard] (secondary).
5. **Confirm** (destructive-style dialog): "Commit 2 files to main? Netlify will redeploy the live app in about a minute." [Commit] [Cancel].
6. **Result**: "Committed a1b2c3d. Deploy starting." [View on GitHub]. Errors: "main changed since this proposal. Ask the agent to propose again." (no blame, says what to do).
