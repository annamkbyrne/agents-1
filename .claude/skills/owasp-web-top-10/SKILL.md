---
name: owasp-web-top-10
description: "Defend against common web risks: broken access control, XSS, CSRF, injection, misconfiguration. Use when reviewing any endpoint or page."
user-invocable: false
---

# Web security basics (OWASP Top 10)

- **Access control:** every function checks session and role itself; the Edge gate is not enough on its own.
- **XSS:** escape output; no `innerHTML` with untrusted data; CSP without `unsafe-inline` scripts.
- **CSRF:** `SameSite=Strict` cookies, POST + JSON content type, `Origin` must match the site.
- **Injection:** validate inputs with schemas; never build shell commands or paths from user input without allow-listing.
- **Misconfiguration:** security headers in `netlify.toml`; no debug output in production.
- **Vulnerable components:** `npm audit` in CI; pin versions; review new dependencies.

---
Owner: `security-expert`. Also used by: `code-reviewer`. Catalogue: `docs/expert-roster.md`.
