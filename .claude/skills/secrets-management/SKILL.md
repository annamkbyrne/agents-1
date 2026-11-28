---
name: secrets-management
description: "Keep secrets in Netlify environment variables only, never in Git, the browser or logs. Use whenever a key, token or password is involved."
user-invocable: false
---

# Secrets management

Secrets: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SESSION_SECRET`, `OWNER_PASSWORD_HASH`, `CLIENT_ACCESS_CODES_HASH`, build hook URLs.

- Set in Netlify UI or `netlify env:set`, scope **Functions**, marked as secret. Not in `netlify.toml`, not in Git, not in `.env` committed files.
- Never use a public build prefix (`PUBLIC_`, `VITE_`) for a secret.
- Never log them, return them, or put them in prompts or error messages.
- CI check: build, then scan `dist/` and function bundles for secret patterns (`sk-ant-`, `github_pat_`, `-----BEGIN`).
- Rotation: GitHub token every 90 days; on any suspected leak rotate immediately and record it.

---
Owner: `security-expert`. Also used by: `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
