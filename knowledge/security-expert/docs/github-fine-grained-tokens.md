# GitHub fine-grained personal access tokens

Sources (read November 2026):
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
- https://docs.github.com/en/rest/repos/contents (permissions required)
- https://docs.github.com/en/rest/git/trees (permissions required)

## Creating the token (GitHub's steps)
1. Verify your email address if you haven't.
2. Profile picture → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
3. **Token name**, then **Expiration**. "Infinite lifetimes are allowed but may be blocked by a maximum lifetime policy." → choose 90 days.
4. **Resource owner:** the account or org that owns the repo. "The token will only be able to access resources owned by the selected resource owner."
5. If the org requires approval, the token is `pending` and "will only be able to read public resources until it is approved."
6. **Repository access:** "You should choose the minimal repository access that meets your needs." → **Only select repositories → `annamkbyrne/agents-1`**. "Tokens always include read-only access to all public repositories on GitHub."
7. **Permissions:** "You should choose the minimal permissions necessary for your needs."
8. **Generate token.**

## Permissions this project needs
| Endpoint | Permission (from the endpoint's docs) |
|---|---|
| `PUT /repos/{o}/{r}/contents/{path}` | "Contents" repository permissions (write); for workflow files also "Workflows" (write) |
| `POST /repos/{o}/{r}/git/trees` | "Contents" repository permissions (write) |
| Git commits and refs | Contents (write) |
| Pull requests (optional PR flow) | Pull requests (write) |

→ Grant **Contents: Read and write** only (Metadata: read is added automatically). **Don't** grant Workflows; without it the token can't change `.github/workflows/`.

## Security guidance (GitHub)
- "Treat your access tokens like passwords."
- "Personal access tokens are like passwords, and they share the same inherent security risks. Before creating a new personal access token, consider if there is a more secure method of authentication available." (A GitHub App is more secure but more setup; the PAT is acceptable for a single-owner app with tight scope and rotation.)
- Store as a secret. For us: Netlify env var `GITHUB_TOKEN`, Functions scope, marked secret.

## Known gaps of fine-grained tokens (GitHub's list)
Contributing to public repos where you're not a member; repos where you're an outside collaborator; multiple organisations at once; Packages; the Checks API; Projects owned by a user account. None affect this project.
