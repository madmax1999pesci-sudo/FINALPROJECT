Sources: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html ; https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens (read from github.com/OWASP/CheatSheetSeries and github.com/github/docs)
Retrieved: 2026-12-14

# Secrets and tokens

OWASP (verbatim): "Enforce the principle of least privilege across all secrets infrastructure... scoped strictly to the specific secrets and operations required." and "Secrets should never be retrievable by everyone and everything."

GitHub fine-grained personal access tokens (from GitHub's docs):
- Each token "is granted specific, fine-grained permissions"; you choose **Only select repositories** and pick this one repository.
- Expiration is chosen at creation; the URL-parameter form documents `expires_in` as "Integer between 1 and 366, or `none`... If not provided, the default is 30 days."
- For our commit flow (git refs, trees, commits, contents) grant **Contents: Read and write** only (Metadata read is added automatically).
- If a token leaks: delete it in Settings → Developer settings → Fine-grained tokens, create a new one, update Netlify.

Market Mood secrets: `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`: Netlify env vars with "Contains secret values" only. A key that was ever pasted into a chat or committed must be rotated.
