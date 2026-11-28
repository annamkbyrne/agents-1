---
name: netlify-config
description: "Write and maintain netlify.toml: build, publish, functions directory, redirects and headers. Use when changing build or routing config."
user-invocable: false
---

# netlify.toml

Starting point is in `docs/03-architecture.md`. Rules:
- `[build] command = "npm run build"`, `publish = "dist"`; `[functions] directory = "netlify/functions"`.
- **Never put secrets in `netlify.toml`.** It's in Git, and its variables aren't available to functions anyway.
- Headers: HSTS, nosniff, Referrer-Policy, Permissions-Policy, CSP (owned by the security-expert); `Cache-Control: no-cache` for `/sw.js`.
- Function rate limits can't be set in `netlify.toml`; they go in each function's `config.rateLimit`.
- Test config changes on a deploy preview before merging.

---
Owner: `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
