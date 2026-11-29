# 0002. Per-client access codes and an owner password, with signed sessions in Blobs
Date: 2026-11-29
Status: proposed (needs owner approval and security-expert sign-off)

## Context
VIP clients need private access to `/library/*` and `/api/download/*`. The owner needs a separate, stronger login for the Agent Console. `docs/03-architecture.md` ("Client login: two options") lists Netlify Identity (option A) and our own access-code login (option B). Identity was deprecated in Feb 2025 and reinstated in Feb 2026, so its future is uncertain. We want no external auth service and nothing new to pay for (ADR 0001). Password guidance: OWASP Password Storage Cheat Sheet, scrypt N=2^14, r=8, p=5 (`knowledge/security-expert/docs/owasp-sessions-csrf-passwords.md`).

## Decision
- **Option B, per client.** Each client gets their own access code in the form `<clientId>.<secret>`. `clientId` matches `^[a-z0-9-]{2,32}$`. `secret` is at least 20 random characters (base32), made by `scripts/hash-secret.mjs`.
- **Env var `CLIENT_ACCESS_CODES_HASH`** holds a JSON object that maps `clientId` to the scrypt hash of the full code, e.g. `{"acme":"scrypt$16384$8$5$<salt>$<hash>"}`.
- **Env var `OWNER_PASSWORD_HASH`** holds the scrypt hash of the owner password in the same format.
- **scrypt parameters:** N=2^14, r=8, p=5, key length 32, 16-byte random salt, NFKC-normalised input, comparison with `timingSafeEqual`. If the `clientId` is unknown, the function still runs one dummy scrypt so the response time doesn't reveal which clients exist.
- **One login endpoint** (`POST /api/login`) with two body shapes: `{ role: "client", code }` or `{ role: "owner", password }`. It uses Netlify rate-limit rule 1, plus an app-level lockout: 5 failures from one IP in 15 minutes locks that IP for 15 minutes.
- **Sessions:** a 256-bit random id, stored in Blobs `sessions` (strong) as `sess_<sha256(id)>` (base64url of the SHA-256 of the id, so the raw id never reaches a Blobs key or log; threat model R5.2 and ruling D2) with `role`, `clientId`, expiry and idle timeout. Two cookies, both `HttpOnly; Secure; SameSite=Strict; Path=/` with the `__Host-` prefix:
  - `__Host-sj_session` = `<id>.<HMAC-SHA256(id, SESSION_SECRET)>`. Functions verify it and then load the Blobs record.
  - `__Host-sj_role` = `<role>.<expMs>.<HMAC>`. A short-lived claim that only the Edge gate reads, because the gate can't reach Blobs within its 50 ms CPU budget.
- **Separate roles.** `client` sessions last 30 days (idle 7 days). `owner` sessions last 12 hours (idle 30 minutes). A client session never satisfies an owner check. Every session check in a function also confirms that the `clientId` is still in `CLIENT_ACCESS_CODES_HASH`, so deleting a client's entry revokes them at once.
- A new session id at every login. Logout deletes the Blobs record and clears both cookies.

## Alternatives
- **Netlify Identity (option A):** per-user passwords and resets, but the platform status has changed twice in a year and it is a separate auth service to depend on. We can revisit it in a later ADR.
- **One shared code for all clients:** simplest, but it can't be revoked per client and leaks easily. Rejected.
- **Netlify site password protection:** needs a paid plan (not re-checked) and is all-or-nothing. Rejected.
- **Argon2id:** stronger memory hardness, but it needs a native dependency. scrypt is built into Node. Rejected for v1.
- **JWT-only sessions (no Blobs):** can't be revoked server-side. Rejected.

## Consequences
- Easier: no vendor, all logic is testable with Vitest, revoking a client means removing one JSON key and redeploying.
- Harder: no self-service password reset (the owner issues a new code). Codes can still be shared within a client's business, though they only expose that client's access.
- Watch: the 4 KB limit on env vars applies only in Lambda compatibility mode (`knowledge/netlify-engineer/docs/netlify-platform.md`). In that mode, count the bytes of all env vars together, since each client entry adds about 100 bytes. If the hashes would no longer fit, move them to Blobs under a new ADR. The role claim stays valid until it expires even after logout, so its lifetime is capped (see `docs/design/v1-architecture.md`, section 5 and the threat model, section 6). Functions always re-check Blobs.
