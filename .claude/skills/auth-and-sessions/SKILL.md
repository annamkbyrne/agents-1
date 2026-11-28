---
name: auth-and-sessions
description: "Implement password hashing, signed HttpOnly session cookies, roles and lockout. Use when building login, logout or any protected endpoint."
user-invocable: false
---

# Auth and sessions

- Owner password: stored only as an scrypt/argon2 hash in `OWNER_PASSWORD_HASH`; compare in constant time.
- Clients: Netlify Identity (`@netlify/identity`, confirm current status) or hashed access codes (`CLIENT_ACCESS_CODES_HASH`). See `docs/03-architecture.md`.
- Session: random 32-byte id stored in Blobs `sessions` `{ role, sub, exp }`; cookie `id.HMAC-SHA256(id, SESSION_SECRET)` with `HttpOnly; Secure; SameSite=Strict; Path=/`. Client: 30 days absolute, 7 days idle. Owner: 12 hours absolute, 30 minutes idle (OWASP session cheat sheet). See `knowledge/security-expert/examples/session.mjs`.
- Roles: `client` → `/library`, downloads. `owner` → everything incl. `/console`, `/api/agents/*`, `/api/proposals/*`.
- Logout deletes the Blobs record. Lockout after 5 failures per IP in 15 min.
- Login form: `autocomplete="current-password"`, allow paste (WCAG 3.3.8).

---
Owner: `security-expert`. Also used by: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
