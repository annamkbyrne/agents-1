---
name: path-allow-listing
description: "Decide which repo paths agents may change, checked on propose and again on Approve. Use when building or reviewing proposal validation."
user-invocable: false
---

# Path allow-listing

Canonical rules in `docs/04-agent-console.md`. Summary:
- ALLOW: `src/content/(articles|trainings|downloads)/<slug>.md(x)`, `src/(pages|components|layouts|styles)/…(.astro|.css|.ts|.tsx|.md)`, `public/images/…(png|jpg|jpeg|webp|svg)`, `docs/<name>.md`.
- DENY (wins over allow): `.github/`, `.claude/`, `netlify/`, `netlify.toml`, `package*.json`, `scripts/`, `public/sw.js`, any `.env`, `..`, absolute paths, backslashes, NUL.
- Limits: 20 files, 200 KB per file, 1 MB total, text only; reject secret-looking content.
- Normalise before matching; check at proposal time and again at Approve time.
- Changes to the rules themselves need the security-expert and an owner-reviewed pull request.

---
Owner: `security-expert`. Also used by: `agent-console-engineer`, `code-reviewer`. Catalogue: `docs/expert-roster.md`.
