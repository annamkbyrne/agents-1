---
name: netlify-deploys
description: "Run deploys: auto-deploy from main, deploy previews, rollbacks and build hooks. Use when releasing or troubleshooting a deploy."
user-invocable: false
---

# Netlify deploys

- Every push to `main` builds and deploys production. Pull requests get deploy previews; run e2e tests there.
- Approved Agent Console commits land on `main` and deploy automatically. No extra step.
- Rollback: Netlify UI → Deploys → pick the last good deploy → Publish deploy. Then fix forward on a branch.
- Build hooks (`POST` to a secret URL) trigger a rebuild without a commit, e.g. after uploading a new private download. Treat the URL as a secret.
- After each production deploy: smoke-test login, library, a download, offline reload, and the console list.

---
Owner: `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
