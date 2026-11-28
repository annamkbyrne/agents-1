---
name: netlify-edge-functions
description: "Gate private paths (/library/*, /console/*) with a Netlify Edge Function that checks the session cookie. Use when protecting pages."
user-invocable: false
---

# Netlify Edge Functions (gate)

- `netlify/edge-functions/gate.ts` with `export const config = { path: ["/library/*", "/console/*"] }`.
- Runs before static files: read the session cookie, verify its HMAC with `Netlify.env.get("SESSION_SECRET")`, check role (`client` for `/library`, `owner` for `/console`), else redirect to `/login?next=…`.
- Edge Functions use a Deno runtime: `Netlify.env.get`, not `process.env`; web-standard APIs (Web Crypto for HMAC).
- Session lookup in Blobs is optional at the edge; the signed cookie plus expiry is the fast check, and functions re-check against Blobs.
- Confirm current Edge Function limits in Netlify docs before relying on them (not covered in `docs/`).

---
Owner: `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
