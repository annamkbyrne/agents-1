---
name: security-testing
description: "Write and run automated tests for auth, allow-list, CSRF and secret leaks. Use when adding a protected endpoint or changing security rules."
user-invocable: false
---

# Security testing

Must-have tests (from `docs/05-testing-and-accessibility.md`):
- 401 without session, 403 with client session, on every owner endpoint.
- 403 on wrong `Origin`.
- Allow-list rejects traversal, absolute, `.github/`, `netlify/`, `.claude/`, `package.json`, backslash, NUL, secret-like content; accepts a normal article path.
- Double approve → one commit. Stale `baseSha` → refusal.
- Tree request includes `base_tree`; ref update has `force: false`.
- No fake secret value appears in any response, header, log or `dist/` file.
- Budget exhausted → 429.
Run with `npm test`; CI blocks merge on failure.

---
Owner: `security-expert`. Also used by: `qa-engineer`. Catalogue: `docs/expert-roster.md`.
