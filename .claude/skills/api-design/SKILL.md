---
name: api-design
description: "Design the app's own /api/* endpoints: methods, inputs, errors and auth. Use when adding or changing a Netlify Function endpoint."
user-invocable: false
---

# API design (our endpoints)

- Paths under `/api/`, set with `export const config = { path, method }`.
- Reads use GET; anything that changes state uses POST with `Content-Type: application/json` and an `Origin` check.
- Validate input with a schema (e.g. zod). Reject unknown fields and oversize bodies.
- Every endpoint declares its role: `public`, `client`, or `owner`. Check it first thing.
- Errors: JSON `{ "error": { "code": "rate_limited", "message": "<friendly text>" } }`. Status 400, 401, 403, 404, 409, 429, 500. Never include stack traces, env vars or upstream error bodies.
- Return `requestId` (from `context.requestId`) for support.
- Endpoint list lives in `docs/04-agent-console.md`. Update it with any change.

---
Owner: `software-architect`. Catalogue: `docs/expert-roster.md`.
