Source: https://github.com/github/rest-api-description (official OpenAPI for docs.github.com/rest)
Retrieved: 2026-12-14

# GitHub: atomic multi-file commit

| Step | Endpoint (summary from OpenAPI) | Body |
|---|---|---|
| 1 | `GET /repos/{owner}/{repo}/git/ref/{ref}` "Get a reference" (`ref` = `heads/main`) | n/a |
| 2 | `GET /repos/{owner}/{repo}/git/commits/{commit_sha}` | n/a → `tree.sha` |
| 3 | `POST /repos/{owner}/{repo}/git/trees` "Create a tree" | `tree` (required), `base_tree` |
| 4 | `POST /repos/{owner}/{repo}/git/commits` "Create a commit" | `message`, `tree` (required), `parents` |
| 5 | `PATCH /repos/{owner}/{repo}/git/refs/{ref}` "Update a reference" | `sha` (required), `force` |

Single-file alternative: `PUT /repos/{owner}/{repo}/contents/{path}` "Create or update file contents" with `message`, `content` (base64) required, `sha` (required when updating), `branch`. It makes one commit per file, so we use the tree flow.

`force: false` makes step 5 fail if `main` moved since step 1: report "main changed, re-propose" instead of overwriting.
Token: fine-grained, this repo only, **Contents: Read and write**.
