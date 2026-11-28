# OWASP Cheat Sheets: Sessions, CSRF, Password storage

Sources (read November 2026):
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

## Session management
- "Session identifiers must have at least `64 bits` of entropy." (We use 256 bits: 32 random bytes.)
- Cookies: `Secure`; `HttpOnly` (no script access); "Session cookies must explicitly set `SameSite=Strict` (preferred) or `SameSite=Lax`"; **don't set `Domain`**; `Path` as restrictive as possible.
- `Max-Age`/`Expires` makes a cookie persistent (stored on disk). Owner sessions: consider a session cookie without Max-Age plus a server-side expiry.
- "The session ID must be renewed or regenerated … after any privilege level change", most importantly at login. → create a new session id at every login; never reuse a pre-login id.
- Timeouts: "Common idle timeouts ranges are 2-5 minutes for high-value applications and 15-30 minutes for low risk applications." Absolute timeouts 4–8 hours for a full working day. → Owner console: idle 30 min, absolute 12 h at most (consider 8 h). Clients: longer, low risk.
- Logout and expiry must invalidate the session **server-side** (delete the Blobs record).

## CSRF
- "**Cross-Site Scripting (XSS) can defeat all CSRF mitigation techniques!**" So CSP and output escaping are part of CSRF defence.
- Options: synchronizer token; **signed double-submit cookie** tied to the session; **Fetch Metadata** (`Sec-Fetch-Site`) "as a lightweight and reliable method to block obvious cross-site requests"; verify `Origin`/`Referer` matches; custom request header for APIs.
- "`SameSite` is useful as a defense-in-depth control but it does not replace a proper CSRF defense in most deployments."
- → Our defence for state-changing `/api/*`: `SameSite=Strict` **plus** reject unless `Origin` equals the site origin **and** `Sec-Fetch-Site` is `same-origin` (when present) **plus** require `Content-Type: application/json` (forces a CORS preflight for cross-site requests).

## Password storage (owner password)
- **Argon2id** minimum configs (any one): m=19456 KiB (19 MiB), t=2, p=1; or m=47104 (46 MiB), t=1, p=1; or m=12288, t=3; m=9216, t=4; m=7168, t=5.
- **scrypt** (built into Node `crypto`): N=2^17, r=8, p=1 (128 MiB); or N=2^16, r=8, p=2; N=2^15, r=8, p=3; **N=2^14 (16 MiB), r=8, p=5**; N=2^13, r=8, p=10.
- bcrypt: work factor ≥ 10, 72-byte input limit. PBKDF2-HMAC-SHA256: 600,000 iterations.
- Unique salt per password. Optional pepper kept separately from the hash (e.g. a second env var).
- In Netlify Functions, scrypt with N=2^14, r=8, p=5 keeps memory at 16 MiB (Node's default `maxmem` is 32 MiB). It's the practical choice. See `examples/password-hash.mjs`.
