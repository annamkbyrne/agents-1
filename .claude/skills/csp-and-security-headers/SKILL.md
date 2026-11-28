---
name: csp-and-security-headers
description: "Set and maintain CSP, HSTS and other security headers in netlify.toml. Use when adding scripts, fonts, images or third-party resources."
user-invocable: false
---

# CSP and security headers

Baseline (in `netlify.toml`):
- `Content-Security-Policy: default-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`

Rules: `connect-src 'self'` keeps the browser from calling Anthropic or GitHub. Any new origin needs a written reason and security-expert sign-off. Avoid inline scripts; if unavoidable use hashes, not `unsafe-inline`. Check headers on a deploy preview.

---
Owner: `security-expert`. Also used by: `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
