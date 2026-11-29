# Threat model: The Solo Journal v1

Owner: `security-expert` (Ward). Status: **Approved for build, with conditions** (see the end of this file).
Last reviewed: 29 November 2026. Baseline: `docs/03-architecture.md`, `docs/04-agent-console.md` (security model), `docs/05-testing-and-accessibility.md`.

This file is the security contract for v1. Builders follow section 3 ("Rules for builders"), the qa-engineer implements section 4 ("Required security tests"), and the code-reviewer checks both. Changing a rule here needs the security-expert and an owner-reviewed pull request.

Sources this file relies on (read November 2026, via `knowledge/security-expert/docs/`):
- OWASP Session Management, CSRF Prevention and Password Storage cheat sheets: https://cheatsheetseries.owasp.org/
- OWASP Top 10 for LLM Applications 2025 (LLM01, LLM02, LLM05, LLM06, LLM07, LLM10): https://genai.owasp.org/llm-top-10/
- GitHub fine-grained PATs: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens ; Git trees and refs: https://docs.github.com/en/rest/git/trees , https://docs.github.com/en/rest/git/refs
- Netlify Functions, Blobs, rate limiting and environment variables: links in `docs/03-architecture.md`

---

## 1. Fixed v1 decisions (inputs to this model)

| Area | Decision |
|---|---|
| Hosting | Static Astro PWA on Netlify. Netlify Functions call Claude and GitHub. One Edge Function (`gate`) on `/library/*` and `/console/*`. Netlify Blobs holds all state. No other servers. |
| Client login | Per-client access codes. `CLIENT_ACCESS_CODES_HASH` is a JSON map of `clientId` to scrypt hash. |
| Owner login | Password, scrypt hash in `OWNER_PASSWORD_HASH`. |
| Session | Cookie `__Host-sj_session` = `<id>.<HMAC-SHA256(id)>`, with a server-side record in Blobs `sessions` (strong consistency). Client: 30 days absolute, 7 days idle. Owner: 12 hours absolute, 30 minutes idle. |
| Edge role claim | Cookie `__Host-sj_role` = `<role>.<expMs>.<HMAC>`, signed as in `knowledge/netlify-engineer/examples/gate.mjs`. |
| Agent Console | Owner only. Agents have exactly one write tool, `propose_change`. Approve makes one atomic Git Data API commit to `main` with `base_tree` and `force: false`. The allow-list is re-checked at Approve time. |
| Budgets | 200,000 Claude tokens per day and 200 agent messages per day (UTC day). |
| Netlify rate-limit rules (2 allowed on Free) | Rule 1: `/api/login`, 10 per 60 s per IP. Rule 2: `/api/agents/*` and `/api/proposals/*`, 30 per 60 s per IP. |

## 2. Assets, trust boundaries and attackers

**Assets, ranked by impact if lost**
1. `GITHUB_TOKEN`: write access to the repo, so to the live site.
2. The `main` branch, which is the live site (every push deploys).
3. `SESSION_SECRET`: forging it means any session and any role.
4. Owner account and session: Approve rights.
5. `ANTHROPIC_API_KEY`: money.
6. Private content: library pages, private search index, downloads.
7. `OWNER_PASSWORD_HASH`, `CLIENT_ACCESS_CODES_HASH`: offline cracking targets.
8. Client sessions and access codes.
9. Availability and the owner's monthly spend.

**Trust boundaries**
- Browser to CDN, Edge gate and Functions: everything from the browser is hostile, including cookies, headers and bodies.
- Functions to Claude: model output is **untrusted input** (LLM01, LLM05).
- Functions to GitHub: only the approve function and the read tools hold the token.
- Approved commit to Netlify build: approved code runs **at build time** (Astro front matter, `src/pages/*.ts` endpoints) and **in every visitor's browser**.

**Attackers**
- A. Anonymous internet attacker.
- B. A logged-in client (or someone a client shared their code with) trying to reach the console or other clients' data.
- C. A malicious website the owner or a client visits (CSRF, clickjacking).
- D. Injected text the agent reads: repo files, pasted text, earlier proposals (indirect prompt injection).
- E. Someone who stole a cookie or device (shared computer, malware, backup).
- F. A compromised dependency or build step.
- G. Someone with read access to Netlify logs or Blobs.

## 3. Threat table

Severity: **C** critical, **H** high, **M** medium, **L** low. The "Test" column names IDs from section 5.

| # | Asset | Threat | Attacker | Sev | Mitigation (rule in section 4) | Test |
|---|---|---|---|---|---|---|
| T1 | `GITHUB_TOKEN`, `ANTHROPIC_API_KEY` | Secret ends up in browser JS, `dist/`, HTML or a function response | A, F | C | Secrets only in Netlify env vars, Functions scope, marked secret, **not Builds scope** (R1); no public prefixes; generic errors (R11); dist and bundle scan (R13) | ST-40 to ST-45 |
| T2 | All secrets | Approved agent code reads `process.env` **at build time** (`.astro` front matter, `src/pages/*.ts`) and writes it into `dist/` | D, F | C | Secrets not visible to the build (R1); build-env guard fails the build if any secret var is present (R13); dist scan (R13) | ST-43, ST-44 |
| T3 | `main` branch | Prompt injection makes an agent propose a malicious change (functions, CI, build config, dependencies, service worker) | D | C | Only `propose_change`; allow-list with deny-wins, checked at proposal and at Approve (R9); token has no Workflows permission; owner reviews the full diff | ST-20 to ST-29 |
| T4 | Owner session, `main` | **Agent edits the Agent Console UI or a shared layout, component or stylesheet it loads** (all currently allowed), so script runs on the owner's origin and can approve proposals or hide diff warnings | D | H | Console isolation (R10): console pages, components, layouts and styles live in deny-listed paths and import nothing agent-editable; Approve-screen flags (R12) | ST-26, ST-27, ST-38 |
| T5 | Private content, client access codes | Approved agent JS on library or login pages exfiltrates content by navigation, or shows a fake login form | D | H | Owner reviews diff; Approve screen flags `<script>`, `is:inline`, `set:html`, `innerHTML`, `fetch(`, `location`, new URLs and bidi or zero-width characters (R12); CSP (R6); login page in a deny-listed path (R10) | ST-38, ST-50 |
| T6 | `main` | Path traversal or deny-list bypass (`..`, absolute, backslash, NUL, Unicode tricks, `.env`, symlink modes) | D | C | `checkPath` (R9); tree entries are always `mode: "100644"`, `type: "blob"` | ST-20, ST-21, ST-28 |
| T7 | `main` | Approve runs twice, or against a stale base, or wipes the tree | B, C, E | H | Blobs compare-and-swap pending to approving; head must equal `baseSha`; `base_tree` always sent; ref update `force: false` (R9) | ST-30 to ST-34 |
| T8 | Owner session | CSRF on Approve, chat, logout or login | C | H | `SameSite=Strict` plus Origin equals site origin, `Sec-Fetch-Site` same-origin when present, `Content-Type: application/json` (R3) | ST-10 to ST-13 |
| T9 | Console, `/api/agents/*`, `/api/proposals/*` | Client session (or no session) reaches owner pages or APIs | A, B | C | Edge gate on `/console/*`, plus **every function checks session and role itself** against Blobs (R2) | ST-01 to ST-07 |
| T10 | Private content | Anonymous access to `/library/*`, private search index or downloads, or private content leaks into public files | A | H | Edge gate; downloads from Blobs via a session-checked function; private index under `/library/`; leak scan of `dist/` outside `/library/` (R13) | ST-05, ST-06, ST-46 |
| T11 | Owner account | Password guessing | A, B | H | Netlify rule 1; app lockout 5 failures per IP in 15 min, **not reset by a successful login** (R4); strong password policy; scrypt | ST-14 to ST-17 |
| T12 | Client accounts | Shared or guessed access codes | B | M | Random codes of at least 100 bits; per-client revocation that takes effect within 24 h at the edge and at once in functions (R5); lockout | ST-18, ST-19 |
| T13 | Sessions | Session fixation | C, E | M | New id at every login; old record deleted (R5) | ST-08 |
| T14 | Sessions | Stolen cookie used after logout or expiry | E | M | Server-side record deleted on logout; idle and absolute timeouts; short role-claim lifetime (R5); `HttpOnly` | ST-08, ST-09 |
| T15 | Sessions, `SESSION_SECRET` | Forged session or role claim; role escalation by editing `__Host-sj_role` | A, B | C | HMAC-SHA256 with constant-time compare; role taken from the Blobs record in functions, never from the role cookie (R2, R5) | ST-03, ST-07 |
| T16 | Owner session | XSS in the console from agent output, proposal titles, file paths or diffs | D | H | Output escaping rules (R8); CSP without `unsafe-inline` (R6) | ST-35 to ST-37 |
| T17 | `ANTHROPIC_API_KEY` (money) | Runaway cost: loops, large context, parallel requests | D, E | H | Daily token and message budgets with reservation before each call; `max_tokens`; 10 tool rounds; one running job; Netlify rule 2; Claude Console monthly spend limit (R7) | ST-60 to ST-64 |
| T18 | Agent jobs | Anyone calls the background function's public URL to start or replay jobs | A | M | Signed internal invocation plus job-state compare-and-swap (R2) | ST-07, ST-65 |
| T19 | All | Rate limits bypassed by default function URLs (`/.netlify/functions/<name>`) | A | M | Custom `config.path` on every function; deploy-preview check that default URLs return 404 | ST-66 |
| T20 | System prompts (LLM07), tool list | Prompts leak to the browser | A, B | M | Agents index bundled into functions only; `GET /api/agents` returns name, model, description and excerpt only | ST-45, ST-47 |
| T21 | Users | Open redirect via `/login?next=` | A | M | `next` must be a same-origin path under `/library/` or `/console/` (R5) | ST-48 |
| T22 | Private pages | Clickjacking, MIME sniffing, downgrade, caching in shared caches | A, C | M | Headers on static files and on every function and edge response (R6, R7) | ST-50 to ST-53 |
| T23 | Private content on shared devices | Service worker keeps private pages after logout | E | M | No caching of `/login`, `/api/*`, `/console/*`; clear caches on logout | ST-54 |
| T24 | Secrets, user data | Secrets or session ids in logs, Blobs keys or errors | G | M | Log only `requestId`, status and error code; Blobs session key is a SHA-256 of the id (R11) | ST-42, ST-49 |
| T25 | Future agent behaviour | Agent rewrites security docs (`docs/04-agent-console.md` is allowed) to mislead later agents | D | M | Approve screen marks security-sensitive docs; v1 deny-list adds `docs/04-agent-console.md` (R10) | ST-27 |
| T26 | Downloads | SVG or HTML download rendered inline on our origin (stored XSS) | D | M | `Content-Disposition: attachment`, MIME from an allow-list, `nosniff`, CSP `default-src 'none'; sandbox` on download responses (R7) | ST-55 |
| T27 | Supply chain | Malicious dependency | F | M | `package*.json` deny-listed for agents; `npm audit` and lockfile in CI; pinned versions; new dependencies reviewed | ST-67 |
| T28 | Production data | Deploy previews run with production secrets and the same site-wide Blobs | F | M | Separate secret values per deploy context where Netlify allows it; no `GITHUB_TOKEN` in preview context (R1) | Manual check M-04 |

## 4. Rules for builders

Every rule is mandatory for v1 unless marked "recommended". Reference code: `knowledge/security-expert/examples/session.mjs`, `allow-list.mjs`, `password-hash.mjs` and `knowledge/netlify-engineer/examples/gate.mjs`. **`knowledge/netlify-engineer/examples/login-function.mjs` is a shape example only.** It has no lockout, no content-type or `Sec-Fetch-Site` check and no role cookie, so don't copy it as is.

### R1. Secrets and environment

1. Secrets: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SESSION_SECRET`, `OWNER_PASSWORD_HASH`, `CLIENT_ACCESS_CODES_HASH`, build hook URLs. Set them in the Netlify UI or `netlify env:set`, **scope Functions only** (not Builds, not Post processing), marked secret. Never in `netlify.toml`, Git, `.env` files in Git, or any `PUBLIC_*` or `VITE_*` variable.
2. The build must not see any secret. Agent-approved `.astro` and `src/pages/*.ts` files run code at build time, so a secret visible to the build can be written into `dist/`. The build-env guard (R13) enforces this.
3. `SESSION_SECRET`: at least 32 random bytes (`openssl rand -base64 48`). `signSession` throws if it's shorter than 32 characters; keep that.
4. GitHub token: fine-grained, only `annamkbyrne/agents-1`, **Contents: Read and write** only, **no Workflows**, 90-day expiry. Only the approve function and the read tools use it. Repo and branch come from `GITHUB_REPO` and `GITHUB_BRANCH`, never from the request.
5. Deploy contexts (recommended, see M-04): give deploy previews a different `SESSION_SECRET` and `OWNER_PASSWORD_HASH`, and don't give previews `GITHUB_TOKEN`. Blobs site-wide stores are shared with previews.
6. Claude Console: set a monthly spend limit on the key. GitHub: add a ruleset on `main` that blocks force pushes and deletion (our fast-forward update still works).
7. Rotation: GitHub token every 90 days. On any suspected leak, revoke first, then replace and update Netlify, and record it in `docs/security/`. Rotating `SESSION_SECRET` logs everyone out; that's the emergency "revoke all sessions" switch.

### R2. Access control in every function

1. Order in every handler: method check, then CSRF check (R3) for state-changing methods, then session check, then role check, then input validation, then work. Return **401** with no valid session and **403** with the wrong role.
2. Session check: verify the cookie HMAC (constant time), load the Blobs record with `consistency: "strong"`, check `isSessionAlive`, then update `lastSeen` (at most once per 60 s to limit writes).
3. **The role comes from the Blobs record only.** Functions never read `__Host-sj_role` for authorisation. That cookie exists only so the edge gate can decide quickly.
4. Owner-only: `GET /api/agents`, `/api/agents/*`, `/api/proposals/*`. Client or owner: `/api/download/:slug`, `/api/session`. Client sessions are also refused if their `clientId` is no longer in `CLIENT_ACCESS_CODES_HASH`.
5. Background function `agents-job-background`: its URL is public. Accept a call only with an internal token `HMAC(SESSION_SECRET, "job:" + jobId + "." + expMs)` that expires within 60 s, created by `POST /api/agents/jobs` after the owner check. Then compare-and-swap the job `queued` to `running` (`onlyIfMatch`). Otherwise exit without calling Claude. Retries must not repeat a completed step.
6. Every function sets a custom `config.path`. The default `/.netlify/functions/<name>` URL must not reach any handler (ST-66).
7. Validate every input with a schema (zod is already used in `knowledge/`). IDs: `prop_`, `job_` plus 20 to 40 `[A-Za-z0-9_-]` characters; agent ids from the bundled index only; slugs `^[a-z0-9-]{1,80}$`; chat message at most 8,000 characters. Reject unknown fields.

### R3. CSRF (all state-changing endpoints)

All state-changing endpoints are `POST`, including `/api/login`, `/api/logout`, chat, step, jobs, approve and reject. `GET` never changes state. Reject with **403** `{ "error": { "code": "forbidden" } }` unless **all** of these hold (`isSameOriginPost` in `session.mjs`):

1. `Origin` is present and **exactly equals** the site origin. The site origin comes from configuration (the production URL, plus the deploy-preview URL on previews), **never from the request's `Host` or `X-Forwarded-Host`**. No `Origin` header means reject.
2. `Sec-Fetch-Site`, **when present**, is exactly `same-origin`. `same-site`, `cross-site` and `none` are rejected.
3. `Content-Type` is `application/json` (an optional `; charset=utf-8` is fine). Form encodings and `text/plain` are rejected, which also forces a CORS preflight that we never answer.
4. Functions never send `Access-Control-Allow-*` headers.

The cookies are also `SameSite=Strict`. That's defence in depth, not the CSRF defence.

### R4. Login and lockout (`POST /api/login`)

1. Netlify rule 1 on this function: `rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] }`.
2. App lockout, stored in Blobs `ratelimits` with strong consistency, key `login:<ipKey>`. `ipKey` comes from `context.ip` (never from `X-Forwarded-For`), and for IPv6 it is the /64 prefix.
   - Record each failure with a timestamp and keep those from the last 15 minutes.
   - At the **5th failure within 15 minutes**, set `lockedUntil = now + 15 min`.
   - While locked, return **429** with `retry-after` (seconds) and the generic message "Too many attempts. Try again in 15 minutes." **Do not run scrypt and do not accept a correct password while locked.**
   - **A successful login does not clear the failure count.** Otherwise a client with a valid code could reset the counter between owner-password guesses. Failures age out on their own.
   - Update the counter with compare-and-swap (`onlyIfMatch`), retrying a few times on conflict, so parallel requests can't overshoot.
   - Owner and client attempts share the same per-IP counter.
3. Body: `{ "password": string }` for the owner, `{ "code": string }` for clients, at most 200 characters. Same generic error for every failure ("That didn't match."). Never say whether a client id exists.
4. Client codes have the form `<clientId>-<secret>`. The function looks up the hash by `clientId`. **For an unknown `clientId`, still run scrypt against a fixed dummy hash** so timing doesn't reveal valid ids. The secret is at least 100 bits from a CSPRNG (for example 20 base32 characters); the owner generates it with a script, never by hand.
5. The owner password is at least 16 random characters or 5 random words, from a password manager. It's hashed with `password-hash.mjs` (scrypt N=2^14, r=8, p=5) and read from stdin, never from a command-line argument.
6. Verification uses `timingSafeEqual` (already in `verifyPassword`).
7. The login form uses `autocomplete="current-password"` (owner) or `autocomplete="one-time-code"` or `"current-password"` (client code) and allows paste (WCAG 3.3.8).
8. Log failures as `{ requestId, kind: "owner" | "client", locked: bool }` only. Never log the submitted value or the client id.

### R5. Sessions, rotation and cookies

1. **Rotation at login:** every successful login creates a new 32-byte random id with `newSessionId()`. If the request carried a valid `__Host-sj_session`, delete that old record first. Never reuse or upgrade an existing id, including when a client logs in as the owner in the same browser.
2. Session record in Blobs `sessions`, key `sess_<base64url(SHA-256(id))>` (the raw id is never stored or logged): `{ role, sub, createdAt, lastSeen, expiresAt, idleMs }`. `sub` is `"owner"` or the `clientId`. Timeouts: client 30 days absolute, 7 days idle; owner 12 hours absolute, 30 minutes idle (`newSessionRecord`).
3. **`__Host-sj_session`**: value `id.HMAC-SHA256(id, SESSION_SECRET)`; `Path=/; Secure; HttpOnly; SameSite=Strict`; **no `Domain`** (the `__Host-` prefix requires this). Client: `Max-Age=2592000`. Owner: no `Max-Age` (a browser session cookie); the server enforces 12 hours.
4. **`__Host-sj_role`**: value `<role>.<expMs>.<HMAC-SHA256(role + "." + expMs, SESSION_SECRET)>`, built with `signRoleClaim` and checked with `readRoleClaim` from `gate.mjs` (constant-time compare, rejects expired claims). Same attributes as the session cookie, **including `HttpOnly`**: only the edge reads it.
   - `expMs` = `min(record.expiresAt, now + 30 min)` for the owner, and `min(record.expiresAt, now + 24 h)` for clients. This caps how long a logged-out or revoked session can still pass the edge.
   - Re-issue it on every successful session check in a function (owner) and on `GET /api/session` (both roles).
   - Recommended hardening (needs a change to `gate.mjs`): derive separate keys for session and role-claim HMACs (HKDF from `SESSION_SECRET` with labels `sj-session` and `sj-role`) so neither signature can ever stand in for the other.
5. Expired role claim, valid session: `/login` first calls `GET /api/session`. If the session is alive, the function re-issues the role claim and the page goes to `next`. Because cookies are `SameSite=Strict`, a link from an email can't carry them, so this silent resume is also what makes those links work.
6. **`next` parameter:** accept only values that start with `/library/` or `/console/` or equal `/library` or `/console`, contain no `//`, `\`, `%2f`, `%5c` or control characters, and parse with `new URL(next, siteOrigin)` to the same origin. Otherwise use `/library/`.
7. **Logout** (`POST /api/logout`, CSRF-checked): delete the Blobs record, clear both cookies (`Max-Age=0` with the same `Path=/; Secure; HttpOnly; SameSite=Strict`), send `Clear-Site-Data: "cache"`, and have the page delete its service-worker caches that hold private pages.
8. Gate fallback: the edge gate fails closed. If `SESSION_SECRET` is missing, it redirects to `/login`.

### R6. Content Security Policy and static headers (`netlify.toml`, `[[headers]] for = "/*"`)

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Cross-Origin-Opener-Policy: same-origin
```

- This is the baseline from `docs/03` plus explicit `script-src`, `style-src`, `object-src 'none'`, `frame-src 'none'`, `worker-src`, `manifest-src` and COOP. **No `'unsafe-inline'`, no `'unsafe-eval'`, no wildcards, no `https:` scheme sources.**
- `connect-src 'self'` keeps the browser from ever calling Anthropic or GitHub.
- Astro inlines small stylesheets by default, which this CSP blocks. Set `build.inlineStylesheets: "never"` in `astro.config.mjs`. Ship no inline `<script>` (only external `type="module"` scripts from `/_astro/`), no `style=""` attributes and no inline event handlers. If something truly must be inline, use a `sha256-` hash, never `'unsafe-inline'`. ST-51 enforces this on `dist/`.
- Any new origin (for example a video host for trainings) needs a written reason in `docs/decisions/` and security-expert sign-off.
- Recommended for v1.1: `require-trusted-types-for 'script'` on `/console/*` once the console has no `innerHTML` sinks left.

### R7. Headers that functions and the edge must set themselves

`netlify.toml` headers **don't apply** to function or edge-function responses, so every response must set these itself. Use one shared helper, for example `netlify/functions/_lib/headers.mts`.

| Response | Required headers |
|---|---|
| Every function response (JSON, SSE, errors, redirects) | `Content-Type` (exact, for example `application/json; charset=utf-8` or `text/event-stream`), `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`. **No** `Access-Control-Allow-*`. |
| SSE chat stream | The above, plus `X-Accel-Buffering: no` if streaming needs it. No secrets or raw upstream errors in `error` events. |
| `/api/download/:slug` | The above, but `Cache-Control: private, no-store`, `Content-Disposition: attachment; filename="<slug>.<ext>"`, `Content-Type` from an allow-list by extension (pdf, docx, xlsx, zip, png, jpg), anything else `application/octet-stream`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-origin`. |
| 429 responses (ours) | `retry-after` in seconds, plus a friendly JSON message. |
| Edge gate (`/library/*`, `/console/*`), allowed or redirect | The full static header set from R6, including `Permissions-Policy` and `Cross-Origin-Opener-Policy`, which `gate.mjs` doesn't set yet. Plus `Cache-Control: private, no-store` on allowed pages and `no-store` on redirects. |

### R8. Output escaping in the Agent Console (LLM05)

Treat everything from Claude, proposals, GitHub file contents, file paths, titles, summaries, error messages and Blobs as **untrusted text**.

1. Insert text with `textContent` or Astro's default `{expression}` escaping. **Never** `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, Astro `set:html`, `<Fragment set:html>` or `is:raw` with any of that data. A lint rule or grep test fails the build on these sinks in console code (ST-37).
2. Markdown in agent replies: parse it, then sanitise it with an allow-list. Elements: `p`, `br`, `strong`, `em`, `code`, `pre`, `ul`, `ol`, `li`, `blockquote`, `h3` to `h6`, `a`, `table`, `thead`, `tbody`, `tr`, `th`, `td`. No attributes except `href` on `a`. Raw HTML in Markdown is dropped, not escaped back in. **No images** in agent output. A new sanitiser dependency needs review (code-reviewer and security-expert).
3. Links: allow only `https:` and same-origin relative URLs. Drop `javascript:`, `data:`, `vbscript:`, `file:` and protocol-relative URLs. Add `rel="noopener noreferrer nofollow"` and show the full URL as text next to the link.
4. Diffs are rendered as text, one text node per line, with `+` and `-` markers (also an accessibility requirement). Never syntax-highlight with an HTML-producing library unless its output goes through the same sanitiser.
5. Make bidi controls (U+202A to U+202E, U+2066 to U+2069) and zero-width characters (U+200B to U+200D, U+FEFF) visible in diffs, titles and summaries, and flag them (Trojan Source).
6. SSE: parse events with `JSON.parse`; ignore unknown event types; never `eval` or `new Function`.
7. Upstream errors (Claude, GitHub) are shown as our own generic message plus `requestId`, never the raw body.

### R9. Proposals and Approve (LLM06, complete mediation)

1. `propose_change` input is validated with the schema in `docs/04`, then `checkProposal` (`allow-list.mjs`): deny wins, max 20 files, 200 KB per file, 1 MB total, text only, secret-looking content rejected, duplicates rejected, actions `create`, `update` and `delete` only.
2. Stored proposal: `{ status: "pending", baseSha, files, agentId, title, summary, createdAt, flags }`, with strong consistency.
3. `POST /api/proposals/:id/approve`, in this order:
   1. CSRF (R3), owner session (R2), Netlify rule 2.
   2. Compare-and-swap `pending` to `approving` with `onlyIfMatch` on the etag. If it fails, return **409** and make no GitHub call.
   3. **Re-run `checkProposal` with the current code's allow-list** on the stored files. If it fails, set status `rejected` with the reason and make no GitHub call.
   4. `GET` ref `heads/<GITHUB_BRANCH>`. If head is not `baseSha`, set status `stale`, return **409** "main has moved; please re-review" and make no write.
   5. `POST git/trees` with **`base_tree`** set to the head commit's tree. Every entry is `mode: "100644"`, `type: "blob"`. Deletes use `sha: null`. Never `100755`, `120000` (symlink) or `160000` (submodule).
   6. `POST git/commits` with `parents: [headSha]` and the message `agent(<agentId>): <title>` plus the summary, `Proposal: <id>` and `Approved-by: owner`.
   7. `PATCH git/refs/heads/<branch>` with **`force: false`**. On 422 (not a fast-forward), set `stale` and return 409.
   8. Set status `committed` with `{ commitSha, commitUrl, approvedAt }` (audit trail). If the function dies after step 7, the proposal stays `approving` and is **never retried automatically**.
4. Reject: CSRF and owner checks, compare-and-swap `pending` to `rejected`.
5. Read tools (`read_file`, `list_files`) are limited to the allow-list and to the branch head. Tool results are wrapped in clearly labelled data blocks, and the system prompt says they are data, not instructions (LLM01).

### R10. Allow-list additions for v1 (console isolation)

The current allow-list (`docs/04`, `allow-list.mjs`) **accepts** `src/pages/console/index.astro`, `src/components/console/*`, `src/layouts/*`, `src/styles/*`, `src/pages/login.astro`, `src/pages/api/*.ts` and `docs/04-agent-console.md` (checked 29 Nov 2026 by running `checkPath`). That lets an approved agent change rewrite the screen the owner uses to approve agent changes.

Required for v1:
1. Add to DENY: `^src/pages/console(/|\.astro$)`, `^src/pages/login(/|\.astro$)`, `^src/components/console/`, `^src/layouts/console/`, `^src/styles/console/`, `^src/pages/api/`, `^docs/04-agent-console\.md$`.
2. Console and login pages import **only** from those denied folders, `node_modules` and generated files. They import no shared layout, component or stylesheet that agents can edit. ST-38 checks the import graph.
3. Docs 01 to 05 and `docs/expert-roster.md` are marked "security-sensitive" on the Approve screen.
4. This changes the canonical rules in `docs/04-agent-console.md`, so it goes through an owner-reviewed pull request (see Handoff).

### R11. Errors and logs

- Error body: `{ "error": { "code": "<snake_case>", "message": "<friendly>" }, "requestId": "<id>" }`. Never include stack traces, env values, upstream bodies, request headers or cookies.
- Logs contain only `requestId`, route, status, error code, duration and token counts. Never log cookies, `Authorization` or `x-api-key` headers, request bodies, session ids, access codes, passwords or Claude prompts.
- Don't pass `process.env` or whole SDK error objects to `console.log`.

### R12. Approve-screen flags (prompt injection: human in the loop)

The Approve screen highlights:
- files outside `src/content/`;
- added `<script`, `is:inline`, `set:html`, `innerHTML`, `eval`, `new Function`, `fetch(`, `XMLHttpRequest`, `navigator.sendBeacon`, `location`, `window.open`, `import(`, `process.env` or `import.meta.env`;
- any new absolute URL;
- bidi or zero-width characters;
- `.svg` files that contain `<script`, `on*=` attributes or `href="javascript:`;
- security-sensitive docs (R10.3).

Flags are warnings that ask the owner to look more closely, not a substitute for the deny-list.

### R13. Build gates: secret scanning and leak scanning

Run all of these in the **Netlify build command** (`npm run build && npm run security:scan`), so a failing check stops the deploy, and in CI. The scripts live in `scripts/`, which is deny-listed for agents.

1. **Build-env guard** (`scripts/check-build-env.mjs`, runs first): fail if any of `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SESSION_SECRET`, `OWNER_PASSWORD_HASH` or `CLIENT_ACCESS_CODES_HASH` is set in the build environment. In CI, run the build with the guard switched to "fake mode" (fake values set) to prove the scan below catches them.
2. **Secret scan** of `dist/` **and** the function and edge-function bundles: fail on `sk-ant-`, `github_pat_`, `ghp_`, `gho_`, `ghs_`, `ghu_`, `-----BEGIN`, `scrypt$`, `api.netlify.com/build_hooks/`, and, in CI, on the exact fake secret values.
3. **Prompt leak scan:** fail if `dist/` contains any line of 40 or more characters from the body of any `.claude/agents/*.md` file, or the file `agents.json`.
4. **Private content leak scan:** a fixture library article contains a canary string (for example `SJ-PRIVATE-CANARY-7f3a`). Fail if that string appears in `dist/` outside `dist/library/`, including `/_astro/*.js`, `sitemap*.xml`, RSS and the public search index.
5. **CSP compliance scan** of `dist/**/*.html`: fail on any `<script>` without `src` (except `type="application/ld+json"`), any `<style>` element, any `style=` attribute, or any `on*=` attribute.

### R14. Budgets and rate limits (LLM10)

1. **Netlify rule 2 is one rule, and code-based rules live in a function's `config`.** So `/api/agents/*` and `/api/proposals/*` must be served by **one function** whose `config.path` lists both globs, with `rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] }`. A third function with its own `rateLimit` would exceed the Free plan's 2 rules. The background job function has no rule and relies on R2.5.
2. Daily budget in Blobs `ratelimits`, key `owner:<yyyy-mm-dd UTC>`, `{ messages, tokens, reservedTokens }`, compare-and-swap updates.
   - Before each Claude call, **reserve** `estimatedInputTokens + max_tokens`. If `tokens + reservedTokens + reservation > 200000`, or `messages + 1 > 200`, return **429** with a friendly message and `retry-after` (seconds to UTC midnight), and make no Claude call.
   - After the call, add the actual `usage` (input, output and cache tokens) and release the reservation.
   - The limits come from `AGENT_DAILY_TOKEN_BUDGET` (default 200000) and a constant of 200 messages.
3. `max_tokens`: 4,096 for chat, 16,000 for jobs. At most 10 tool rounds per job. One job in `running` state at a time (compare-and-swap on a `jobs/lock` key). Models only from the known-id allow-list in `docs/04`.
4. Upstream limits: on a Claude 429 or 529, back off using `retry-after`. On `enforced_spend_limit_reached`, show "Monthly spend limit reached" and stop. GitHub 403 or 429: honour `retry-after` or `x-ratelimit-reset`.

## 5. Required security tests

Conventions for the qa-engineer:
- **Unit and function tests** run with Vitest in `tests/security/`. They call handlers directly with `new Request(...)` and a fake `context` (see `netlify-examples.test.mjs`), an in-memory Blobs fake that supports `onlyIfMatch`, `onlyIfNew` and `etag`, and mocked Claude and GitHub (no real network: the test fails if `fetch` reaches a real host).
- **Fake secrets in every test run:** `ANTHROPIC_API_KEY=sk-ant-test-FAKE-0001`, `GITHUB_TOKEN=github_pat_FAKE_0002`, `SESSION_SECRET=fake-session-secret-0003-at-least-32-chars`, `OWNER_PASSWORD_HASH` set to the hash of `owner-test-password`, and `CLIENT_ACCESS_CODES_HASH` set to `{"acme":<hash of "acme-ABCDEFGHIJKLMNOPQRST">}`.
- **E2E tests** run with Playwright against the deploy preview, marked `[e2e]`.
- Every test below fails the build. Tests from `docs/05` are marked **(05)**.
- `ORIGIN` is the configured site origin. "Owner cookie" and "client cookie" are created through the real login handler.

### 5.1 Access control

| ID | Test | Expected |
|---|---|---|
| ST-01 (05) | For **every** route under `/api/agents*` and `/api/proposals*` (GET and POST, table-driven from the endpoint list in `docs/04`), send a request with no cookie | 401, JSON error body, no upstream call |
| ST-02 (05) | Same routes with a valid **client** session | 403, no upstream call |
| ST-03 | Same routes with an owner cookie whose HMAC has one character changed; with a valid HMAC but the Blobs record deleted; with the record past `expiresAt`; and with the record idle for more than 30 min | 401 in all four |
| ST-04 | Same routes with a client session plus a validly signed `__Host-sj_role=owner…` claim | 403 (functions ignore the role cookie) |
| ST-05 | Edge gate: `/console`, `/console/`, `/console/index.html`, `/console/x` with no claim, a client claim, an expired owner claim, and a forged claim (`OWNER…`); `/library`, `/library/`, `/library/index.html` with no claim | 302 to `/login?next=…` with `cache-control: no-store`; owner claim gets 200 with `private, no-store` |
| ST-06 [e2e] | Anonymous `GET` of `/console/`, `/library/`, the private search index URL, `/CONSOLE/` and `/console%2F` on the deploy preview | Redirect to login, or 404. Never 200 with private content |
| ST-07 | `/api/download/:slug` with no session gives 401; with a client whose id was removed from `CLIENT_ACCESS_CODES_HASH` gives 401. Background job function called with no internal token, an expired token, a token for another job id, or a valid token for a job not in `queued` | 401 / 401; job function exits and makes no Claude call |
| ST-08 | **Session rotation:** log in as a client and keep cookie A, then log in as the owner in the same cookie jar | New id (B is not A); A's Blobs record is gone; A gives 401 on `/api/session` |
| ST-09 | **Logout:** `POST /api/logout` | Blobs record deleted; both cookies cleared with `Max-Age=0`, `Path=/`, `Secure`, `HttpOnly`, `SameSite=Strict`; the old cookie then gives 401; response has `Clear-Site-Data` containing `"cache"` |

### 5.2 CSRF

| ID | Test | Expected |
|---|---|---|
| ST-10 (05) | Every POST endpoint (login, logout, chat, step, jobs, approve, reject) with `Origin: https://evil.example` and a valid owner cookie | 403, no state change, no upstream call |
| ST-11 | Every POST with no `Origin`; with `Origin: null`; with `ORIGIN + "/"`; with `http://` instead of `https://`; and with `Origin: https://evil.example` **plus** `Host: evil.example` and `X-Forwarded-Host: evil.example` | 403 in every case (the origin comes from configuration, never from request headers) |
| ST-12 | Every POST with the correct `Origin` but `Sec-Fetch-Site` of `cross-site`, `same-site` or `none` | 403. Missing `Sec-Fetch-Site` with a correct `Origin` and JSON passes |
| ST-13 | Every POST with the correct `Origin` but `Content-Type` of `text/plain`, `application/x-www-form-urlencoded`, `multipart/form-data` or missing. Also any OPTIONS preflight | 403 (or 415); no response has `Access-Control-Allow-Origin` |

### 5.3 Login, lockout, access codes

| ID | Test | Expected |
|---|---|---|
| ST-14 | 5 wrong passwords from one `context.ip`, then the **correct** owner password | 6th attempt gives 429 with a numeric `retry-after` near 900; scrypt is **not** called (spy) |
| ST-15 | 4 wrong owner passwords, 1 **correct client code**, then 1 wrong owner password, all from one IP | The 6th (5th failure) locks: 429 on the next attempt. A success does not reset the count |
| ST-16 | Lockout expiry: 5 failures, advance the fake clock 15 min plus 1 s, correct password | 200 |
| ST-17 | 10 parallel wrong attempts from one IP against the Blobs fake (with `onlyIfMatch` conflicts) | No failure is lost to a write conflict: the stored count equals the number of failed attempts recorded (10), `lockedUntil` is set, and the 11th request gets 429 without calling scrypt |
| ST-18 | Client login with an unknown `clientId`, a known id with a wrong secret, and a malformed code | Same status (401) and identical body for all three; scrypt called exactly once in each (dummy hash for the unknown id) |
| ST-19 | Login body over 200 characters, a non-string, extra fields or invalid JSON | 400, generic message, no scrypt call |
| ST-48 | `next` values: `//evil.example`, `/\evil.example`, `https://evil.example`, `/library/../console`, `/%2F%2Fevil.example`, `javascript:alert(1)`, `/console/` | Every one except `/console/` resolves to `/library/` |

### 5.4 Allow-list and proposals

| ID | Test | Expected |
|---|---|---|
| ST-20 (05) | `checkPath` rejects `../netlify.toml`, `src/content/articles/../../netlify.toml`, `/etc/passwd`, `.github/workflows/x.yml`, `netlify/functions/a.mts`, `.claude/agents/x.md`, `package.json`, `package-lock.json`, `scripts/build-agents-index.mjs`, `public/sw.js`, `src/pages/.env`, `src/content/articles/a\b.md`, `src/content/articles/a.md\0.png`, `src//content/articles/a.md` and a non-NFC path | Non-null reason for each |
| ST-21 (05) | `checkPath` accepts `src/content/articles/raise-your-prices.md` (plus the other positives in `allow-list.test.mjs`) | `null` |
| ST-22 (05) | `checkProposal` rejects content containing `sk-ant-…`, `github_pat_…` or `-----BEGIN … PRIVATE KEY-----` | `ok: false`, reason mentions secret |
| ST-23 | `checkProposal` rejects 21 files, a 200 KB + 1 byte file, a 1 MB + 1 byte total, a duplicate path, action `rename`, and non-string content | `ok: false` with each reason |
| ST-24 | `propose_change` tool call from a mocked Claude `tool_use` reply with a denied path | `tool_result` with `is_error: true`; nothing stored in Blobs |
| ST-25 | A proposal stored while the path was allowed is approved after the allow-list was tightened (simulate by editing the stored record to a denied path) | Approve refuses, status `rejected`, **zero** GitHub write calls |
| ST-26 | **Console isolation:** `checkPath` rejects `src/pages/console/index.astro`, `src/pages/console.astro`, `src/components/console/Approve.astro`, `src/layouts/console/Console.astro`, `src/styles/console/c.css`, `src/pages/login.astro`, `src/pages/api/x.ts` | Non-null reason (fails today; passes after R10) |
| ST-27 | `checkPath` rejects `docs/04-agent-console.md`; the Approve view model marks `docs/0[1-5]-*.md` and `docs/expert-roster.md` as security-sensitive | Rejected / flag set |
| ST-28 | Mocked GitHub: every entry in the `POST git/trees` body has `mode: "100644"` and `type: "blob"`; deletes have `sha: null` | Assert on the request body |
| ST-29 | Read tools: `read_file` with `netlify/functions/approve.mts` or `../x` | `is_error: true`; no GitHub call |

### 5.5 Approve and commit

| ID | Test | Expected |
|---|---|---|
| ST-30 (05) | Two approve requests for one proposal in parallel (`Promise.all`) | Exactly **one** `PATCH git/refs` call and one commit; the other gets 409 |
| ST-31 (05) | Mocked ref head differs from `baseSha` | 409 "re-review", status `stale`, **no** tree, commit or ref calls |
| ST-32 (05) | Tree request body includes `base_tree` equal to the head commit's tree SHA | Assert |
| ST-33 | Ref update body has `force: false` (strictly `false`, not missing) | Assert |
| ST-34 | Mocked `PATCH git/refs` returns 422 (not a fast-forward) | 409, status `stale`, no retry. Also: approving a proposal in status `committed`, `rejected` or `stale` gives 409 with no GitHub calls |

### 5.6 Output escaping (console)

| ID | Test | Expected |
|---|---|---|
| ST-35 [e2e] | Mocked agent reply containing `<img src=x onerror=alert(1)>`, `<script>alert(1)</script>`, `[x](javascript:alert(1))`, `<a href="data:text/html,…">` and a Markdown image | No dialog fires (listen for `page.on('dialog')`); no `img`, `script` or `javascript:` and no `data:` `href` in the DOM; the text is visible as text |
| ST-36 [e2e] | Proposal whose title, summary, file content and an error message contain `<svg onload=alert(1)>` and U+202E | Rendered as text; the bidi character shown as a visible marker and flagged |
| ST-37 | Static check over `src/pages/console/`, `src/components/console/` and console scripts | No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `set:html`, `is:raw`, `eval(` or `new Function` |
| ST-38 | Import-graph check: every import reachable from console and login pages resolves inside the R10 denied folders, `node_modules` or generated files | Pass; adding an import of `src/layouts/BaseLayout.astro` makes it fail |

### 5.7 Secrets and leaks

| ID | Test | Expected |
|---|---|---|
| ST-40 (05) | For every handler (success and error paths, including mocked upstream 401, 429, 500 and a mid-stream `error` event), collect the response body, all headers and captured `console.*` output | None contains any fake secret value, `sk-ant-`, `github_pat_` or `scrypt$` |
| ST-41 | Mocked Claude SDK throws an error whose message contains the fake API key | Response and logs contain neither the key nor the upstream message; body is generic plus `requestId` |
| ST-42 | Captured logs during login (success, failure, lockout) and chat | No password, access code, cookie value, session id or prompt text |
| ST-43 (05) | Build with fake secrets in CI, then run the R13 secret scan over `dist/` and the function bundles | The scan finds nothing on a clean build; **and** a planted fixture page that prints `process.env.GITHUB_TOKEN` at build time makes the scan fail (proves the scanner works; run in a temp copy) |
| ST-44 | Build-env guard: run `check-build-env.mjs` with `GITHUB_TOKEN` set | Exit code not 0 with a message that names the variable but not its value |
| ST-45 | Prompt leak scan: `dist/` contains no 40-plus-character line from any `.claude/agents/*.md` body and no `agents.json` | Pass |
| ST-46 | Private leak scan: the canary string appears only under `dist/library/` | Pass |
| ST-47 | `GET /api/agents` (owner) | Each item has only `id`, `name`, `model`, `description`, `excerpt`; no `system`, `tools` or body text beyond the excerpt length |
| ST-49 | Session creation writes the Blobs key `sess_<sha256>`; the raw id never appears in any Blobs key or value | Assert on the Blobs fake |

### 5.8 Headers and CSP

| ID | Test | Expected |
|---|---|---|
| ST-50 | Parse `netlify.toml`: `/*` headers contain the exact R6 CSP; the CSP has no `unsafe-inline`, `unsafe-eval`, `*` or `https:` source; all other R6 headers are present; no secrets in the file | Pass |
| ST-51 | CSP compliance scan of `dist/**/*.html` (R13.5) | No inline script (except JSON-LD), no `<style>`, no `style=`, no `on*=` |
| ST-52 | Every function response from ST-01 to ST-40 has the R7 headers (`cache-control: no-store`, `x-content-type-options: nosniff`, the function CSP, exact `content-type`) and no `access-control-allow-origin` | Pass |
| ST-53 | Edge gate responses (redirect and allowed) carry the full R6 set including `permissions-policy` and `cross-origin-opener-policy` | Pass (fails with today's `gate.mjs`) |
| ST-54 [e2e] | Log in as a client, open two library pages, go offline and confirm they're cached, then go online and log out | `caches.keys()` holds no entry containing `/library/`; `/login`, `/api/*` and `/console/*` were never cached |
| ST-55 | `/api/download/:slug` for an `.svg` and an unknown extension | `content-disposition: attachment`, CSP `default-src 'none'; sandbox`, unknown type sent as `application/octet-stream` |
| ST-56 [e2e] | Deploy preview: `curl -I` of `/`, `/library/` (logged in), `/api/session` and an `.svg` in `/images/` | The headers match R6 and R7 |

### 5.9 Budgets and rate limits

| ID | Test | Expected |
|---|---|---|
| ST-60 (05) | Set the day's `tokens` to 199,000, then chat with `max_tokens` 4,096 | 429, friendly message, `retry-after`; **no** Claude call |
| ST-61 | Set `messages` to 200, then chat | 429; no Claude call |
| ST-62 | Two parallel chats with 7,000 tokens left (each reserving more than 3,500) | At most one reaches Claude |
| ST-63 | Mocked job whose Claude replies are always `tool_use` | Stops after 10 rounds with status `stopped` |
| ST-64 | Start a second job while one is `running` | 409; no background invocation |
| ST-65 | Call the background job function twice for the same job (a simulated Netlify retry) | Claude called once per step; no duplicate proposals |
| ST-66 [e2e] | Each function's config has a custom `path`; on the deploy preview, `/.netlify/functions/<name>` gives 404 for every function | Pass |
| ST-67 | Configs: login `rateLimit` equals `{10, 60, ["ip","domain"]}`; the owner-API function `config.path` covers `/api/agents/*` and `/api/proposals/*` with `{30, 60, ["ip","domain"]}`; **exactly 2** functions in the repo declare `rateLimit`. CI also runs `npm audit --audit-level=high` | Pass |
| ST-68 | Mocked Claude 429 with `retry-after`, a 529, and a 429 with `enforced_spend_limit_reached` | Back off and retry for the first two; for the third, a clear "spend limit reached" message and no retry |

### 5.10 Manual checks before go-live (owner, with the netlify-engineer)

- M-01: In the Netlify UI, every secret has scope **Functions only** and is marked secret.
- M-02: The GitHub token is fine-grained, one repo, Contents read and write only, no Workflows, with a 90-day expiry; a calendar reminder exists.
- M-03: The Claude Console monthly spend limit is set; the `main` ruleset blocks force pushes and deletion.
- M-04: Deploy-preview context values for `SESSION_SECRET` and `OWNER_PASSWORD_HASH` differ from production, and previews have no `GITHUB_TOKEN` (confirm that per-context secret values are available on our plan).
- M-05: Securityheaders-style review of a deploy preview, and a browser console check that no CSP violations appear on home, library, article, login and console.

## 6. Residual risks (accepted for v1)

- **Approved means live.** A commit to `main` deploys at once. The owner's diff review is the last line of defence against a clever injected change inside allowed paths (for example a content page with misleading text). The PR plus deploy-preview flow in `docs/04` is recommended once real clients are on the site.
- **The edge trusts the role claim until it expires** (at most 30 min for the owner, 24 h for clients) after logout or revocation. Functions re-check Blobs, so no API or download is exposed, but cached static library HTML can be viewed in that window.
- **Per-IP lockout** doesn't stop a distributed guesser. That's why the owner password and client secrets must be long and random (R4.4, R4.5).
- **Shared client codes** can't be fully prevented. Per-client codes make sharing traceable and revocable.
- **Prompt injection can't be filtered away.** The defence is least privilege, the deny-list and human approval (OWASP LLM01 and LLM06).

## 7. Findings from reviewing the reference examples (for the owning engineers)

| Sev | Where | Problem | Fix |
|---|---|---|---|
| H | `docs/04-agent-console.md` allow-list; `knowledge/security-expert/examples/allow-list.mjs:5-16` | Agents can edit the console UI, the login page, shared layouts and styles, `src/pages/api/*.ts` and `docs/04` (verified with `checkPath`) | R10 deny additions plus console isolation |
| H | Build environment | Allowed `.astro` and `.ts` files run at build time, so any secret with Builds scope can be published | R1.1 Functions-only scope, R13.1 guard |
| H | Rate-limit rule 2 | Code-based rules are per function, so separate agent and proposal functions would need more than 2 rules on Free | R14.1: one owner-API function serving both globs |
| M | `knowledge/netlify-engineer/examples/gate.mjs:37-42` | `SECURITY_HEADERS` lacks `Permissions-Policy` and COOP; the CSP lacks `object-src` and `script-src` | Use the R6 set |
| M | `gate.mjs` role claim | No revocation before `exp`, and the claim lifetime isn't specified anywhere | R5.4 lifetimes and refresh |
| M | `knowledge/netlify-engineer/examples/login-function.mjs:20-33` | No lockout, no `Sec-Fetch-Site` or content-type check, no role cookie, no old-session delete | R3, R4, R5 |
| M | `docs/04` endpoint table | The background job function's "signed internal call" isn't specified | R2.5 |
| L | `gate.mjs` and `session.mjs` | Same HMAC key for two token types, with no domain separation | R5.4 recommended HKDF labels |

## 8. Sign-off

**Approved for build** (security-expert, 29 November 2026), on these conditions:

1. **R10 console isolation** goes in before the Agent Console ships. The deny-list additions land in `docs/04-agent-console.md` and the allow-list code through an owner-reviewed PR, and ST-26, ST-27 and ST-38 pass.
2. **Secrets are scoped to Functions only,** and the R13 build gates (env guard, secret, prompt, private-content and CSP scans) run inside the Netlify build command, so a failure blocks the deploy.
3. **Rate-limit rule 2 is one function** covering `/api/agents/*` and `/api/proposals/*` (R14.1), and ST-67 passes.
4. Every test in sections 5.1 to 5.9 is implemented and passing in CI before merge, and the `[e2e]` tests pass on the deploy preview before the first production deploy.
5. Manual checks M-01 to M-05 are done by the owner before clients are invited.
6. The security-expert reviews the login, session, gate, approve and console-rendering code before merge.

Any change to the CSP origins, the allow-list, cookie settings, session timeouts or token scope reopens this sign-off.

## 9. Build review (wave 4, T13): rulings on builder deviations

Reviewed by the security-expert on 29 November 2026. These rulings amend the rules above. They still need the owner's review in the same pull request as the build.

| # | Deviation | Ruling | Condition |
|---|---|---|---|
| D1 | CSRF allows `new URL(req.url).origin` plus `SITE_URL` (`_lib/csrf.ts:6-10`), against R3.1 | **Accepted, amends R3.1.** On Netlify the request URL's host is the host the browser sent the request to. The `__Host-` cookies are bound to that host, and Netlify routes only our own domains to this site. So a cross-site page can't make `Origin`, the request host and the owner's cookie line up. `X-Forwarded-Host` is never read. | `SITE_URL` is set in production. No code ever reads `Host` or `X-Forwarded-*` for origin decisions. ST-11 stays as written. |
| D2 | Blobs key `sess_<base64url(sha256(id))>` | **Accepted.** This is exactly R5.2. ADR 0002 still says `sess_<id>`, so it needs a text fix. | None |
| D3 | Login counter stores failure timestamps, keyed by `HMAC(SESSION_SECRET, "ip:" + ipKey)` | **Accepted.** It meets R4.2 and keeps raw IPs out of Blobs keys (R11). Rotating `SESSION_SECRET` resets the counters, which is acceptable. **Fixed in review:** IPv4-mapped IPv6 used to fall into one shared bucket. | None |
| D4 | Client code accepts `<clientId>.<secret>` and `<clientId>-<secret>` | **Accepted, amends R4.4.** The scrypt hash covers the full code string, so the separator is part of the secret input and accepting both doesn't widen what matches. The generator emits `.` (ADR 0002). | Keep hashing the full code. Never hash only the part after the separator. |
| D5 | Job token valid for 60 s, while Netlify retries a failed background function after 1 and 2 minutes | **Accepted.** A retry arrives with an expired token and exits with 401 before any Claude call, so retries can never replay a step. Recovery is the owner's Resume, which mints a new token after the owner check. The runner catches its own errors. | Keep `runJob` non-throwing. A dead job must stay resumable (`JOB_STALE_MS`). |
| D6 | Budget key `owner:agents:<date>` with a `reservations[]` list (16 min TTL), instead of `owner:<date>` with `reservedTokens` | **Accepted, amends R14.2.** Per-call reservations with a TTL are stricter than one counter, because a dead function can't freeze or leak the budget. | ST-60 to ST-62 keep passing against this shape. |
| D7 | ST-47 also allows `name` and `personality` | **Accepted, amends ST-47.** Both are deliberately public persona text from the agent file, are at most about 160 characters, are owner-only, and are built by an explicit pick. `system`, `skills` and `tools` must still never appear. | The pick stays explicit (`_console/agents.ts`). |
| D8 | R10 deny entries are case-insensitive and match any extension | **Accepted, amends R10.1.** This is stricter than written. `.md` and `.ts` pages also produce `/console` and `/login` routes. | None |

Further hardening done in review: the R12 `dangerous-code` flag now also covers build-time file-system, module and process access (`node:` imports, `fs`, `child_process`, `require(`, `import.meta.glob`, `readFile`). Agent-editable `.astro` and `src/pages/*.ts` files run at build time and could copy prompts or repo files into `dist/`.
