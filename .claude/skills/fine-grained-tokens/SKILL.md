---
name: fine-grained-tokens
description: "Create, scope, store and rotate the fine-grained GitHub token. Use when setting up or reviewing GitHub credentials."
user-invocable: false
---

# Fine-grained GitHub token

Source: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens

- Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
- Repository access: **Only select repositories → `annamkbyrne/agents-1`**.
- Permissions: **Contents: Read and write** only (Metadata read is automatic). Add Pull requests: read and write only if the PR workflow is used. **No Workflows permission**, so `.github/workflows/` can't be changed.
- Expiration: 90 days; calendar reminder to rotate.
- Store only in Netlify env var `GITHUB_TOKEN`, Functions scope, marked secret. Never in Git, logs, the browser or chat.
- On suspected leak: revoke in GitHub first, then create a new token and update Netlify.

---
Owner: `security-expert`. Also used by: `api-integration-expert`. Catalogue: `docs/expert-roster.md`.
