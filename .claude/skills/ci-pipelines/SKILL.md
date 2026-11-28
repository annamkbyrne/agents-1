---
name: ci-pipelines
description: "Run tests on every push and block failing builds. Use when setting up or changing CI."
user-invocable: false
---

# CI pipelines

- Netlify build command: `npm ci && npm run lint && npm run typecheck && npm test && npm run build && npm run scan-secrets`. Any failure stops the deploy.
- E2E and axe run against the deploy preview (GitHub Actions on `deployment_status`, or Netlify build plugin).
- Changes to `.github/workflows/` are owner-only (the Agent Console token can't touch them).
- Keep CI under 10 minutes; cache `node_modules`.
- A red build on `main` is the top priority; the orchestrator assigns it immediately.

---
Owner: `qa-engineer`. Also used by: `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
