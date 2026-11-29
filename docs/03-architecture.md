# 3. Architecture: static Netlify site plus Netlify Functions

## Overview

```
 Phone / browser (PWA)
   │  HTML, CSS, JS, manifest, service worker (static, cached)
   ▼
 Netlify CDN ──► Edge Function "gate"  ── checks the session cookie on private paths
   │
   ├── Static files (built from Markdown at deploy time)
   │
   └── /api/*  Netlify Functions (Node, server-side only)
         ├── auth:   login, logout, session
         ├── content: private downloads, view/download counters
         └── agents:  list, chat, job status, proposals, approve   (owner only, see file 4)
               │                    │
               ▼                    ▼
        Netlify Blobs          External APIs (server-side only)
   (sessions, jobs, proposals,   ├── Claude API  (ANTHROPIC_API_KEY)
    counters, private files)     └── GitHub REST API (GITHUB_TOKEN)
                                         │
                                         ▼
                       commit to main ──► Netlify auto-deploys the new version
```

**Principles**
1. Everything that can be static is static: fast, cacheable, cheap, works offline.
2. Functions hold every secret and every privileged action.
3. The browser is never trusted: every function re-checks auth, inputs and limits.

## Front end

- **Static site generator:** [Astro](https://astro.build) or [Eleventy](https://www.11ty.dev). Both turn Markdown into pages and run fine on Netlify. Astro is the suggested default (content collections with typed front matter, small JS by default). Either is free and open source.
- **Build-time search:** generate `search-index.json` at build time and search it in the browser. No search API.
- **PWA files:** `manifest.webmanifest`, `sw.js`, icons (see file 2).

## Netlify Functions: what the official docs say

| Topic | Detail | Source |
|---|---|---|
| Format | `export default async (req: Request, context: Context) => new Response(...)` in `netlify/functions/*.mts` | [Functions API](https://docs.netlify.com/build/functions/api/) |
| Routing | `export const config = { path: "/api/agents/chat", method: "POST" }` | Functions API |
| Context | `context.ip`, `context.geo`, `context.requestId`, `context.cookies.get/set/delete`, `context.waitUntil()` | Functions API |
| Synchronous limit | **60 seconds, not configurable**; scheduled functions 30 s | [Configuration for functions](https://docs.netlify.com/build/functions/configuration/) |
| Memory | configurable in `config`, e.g. `memory: "2gb"` | Configuration for functions |
| Streaming | return a `ReadableStream` body; **60 s** limit, **20 MB** response | Functions API |
| Background | `config.background = true` (or a `-background` file-name suffix). Runs **up to 15 minutes**. Caller gets an empty **`202`** immediately. On error it retries after 1 minute, then 2 minutes later. Available on Free, Personal and Pro. | [Background Functions](https://docs.netlify.com/build/functions/background-functions/) |
| Rate limits | `config.rateLimit = { windowLimit, windowSize, aggregateBy: ["ip","domain"] }`. **Free/Personal: 2 code-based rules per project; Pro: 5.** `windowSize` max 180 s. Not settable in `netlify.toml` for functions. | [Rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/) |

Because background functions retry on error, their work must be **idempotent**: check the job status in Blobs before doing anything, so a retry doesn't call Claude twice or commit twice.

## Environment variables

From [Environment variables and serverless functions](https://docs.netlify.com/build/functions/environment-variables/):

- Set them in the Netlify UI, CLI or API. The variable's **scope must include Functions**.
- Read them in functions with `process.env.NAME` (Netlify's docs also show `Netlify.env.get("NAME")`, at least for Edge Functions; `process.env` is the documented form for functions).
- **Variables declared in `netlify.toml` are not available to functions.** Secrets must not go in `netlify.toml` anyway, because it is committed to Git.
- In Lambda compatibility mode, all env vars together must fit in **4 KB**.
- Never put a secret in a variable the front-end build reads (for example `PUBLIC_*` or `VITE_*` prefixes), because the build copies those into browser JavaScript.

| Variable | Used by | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | agent functions | Mark as secret. Set a spend limit in the Claude Console too. |
| `GITHUB_TOKEN` | approve function | Fine-grained PAT, this repo only, Contents read/write (file 4) |
| `GITHUB_REPO` | approve function | `annamkbyrne/agents-1` |
| `GITHUB_BRANCH` | approve function | `main` |
| `SESSION_SECRET` | auth, gate | 32+ random bytes, used to sign session cookies (HMAC-SHA256) |
| `OWNER_PASSWORD_HASH` | owner login | Hash (e.g. scrypt) of the Agent Console password, never the plain password |
| `CLIENT_ACCESS_CODES_HASH` | client login (option B only) | Hashes of per-client access codes |
| `AGENT_DAILY_TOKEN_BUDGET` | agent functions | App-side cap on Claude tokens per day |

## Netlify Blobs (built-in key/value storage)

From [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/):

- `import { getStore } from "@netlify/blobs"`; `getStore("jobs")` is site-wide and survives deploys. `getDeployStore()` is per deploy (don't use it for sessions or proposals).
- `store.setJSON(key, value, { onlyIfMatch, onlyIfNew })`, `store.get(key, { type: "json", consistency: "strong" })`, `store.delete(key)`, `store.list({ prefix })`.
- `set` returns an `etag`; `onlyIfMatch` lets you do safe compare-and-swap updates (use it for proposal status changes so a proposal can't be approved twice).
- **Default consistency is eventual (up to 60 s).** Use `consistency: "strong"` for sessions, job status, proposals and rate-limit counters.
- Limits: store name 64 bytes, key 600 bytes, object 5 GB, metadata 2 KB.

| Store | Keys | Contents |
|---|---|---|
| `sessions` | `sess_<base64url(sha256(id))>` (the raw id is never stored) | role (`client` or `owner`), client id, expiry |
| `jobs` | `job_<id>` | agent job status, progress events, final result |
| `proposals` | `prop_<id>` | proposed file changes, base commit SHA, status, audit trail |
| `ratelimits` | `owner:agents:<yyyy-mm-dd>`, `login:<ipHash>` | request and token counts per day; failed-login timestamps |
| `files` | `dl_<slug>` | private download files |
| `stats` | `views:<slug>` | anonymous counters |

## Protecting private content

**Anything in the static publish folder can be fetched by URL.** So gating needs a server-side check.

1. **Pages:** put all members-only pages under `/library/*`. A Netlify **Edge Function** on `/library/*` checks for a valid signed session cookie and redirects to `/login` if missing. *(Edge Functions run before static files; confirm the exact limits on the Edge Functions docs page before building, as this research did not cover them.)*
2. **Downloads:** don't put private files in `public/`. Upload them to the Blobs store `files` (a small script run by the owner) and serve them from `/api/download/:slug`, which checks the session and streams the file. Streaming responses can be up to 20 MB; host anything bigger elsewhere (or split it).
3. **Search index:** generate two indexes and serve the private one from behind the gate.
4. **Service worker:** don't cache `/login`, `/api/*` or the Agent Console. Clear caches on logout.

### Client login: two options

| | **A. Netlify Identity** (recommended for per-client accounts) | **B. Own access-code login** |
|---|---|---|
| What it is | Netlify's built-in user accounts, invite-only signups | A function checks a code against hashes in an env var and sets a signed cookie |
| Pros | Each client has their own login, password reset, can be revoked individually | Nothing extra to set up, fully under our control |
| Cons | Netlify deprecated Identity in Feb 2025, then reversed that in Feb 2026 ([Netlify blog](https://www.netlify.com/blog/auth0-extension-identity-changes); [community summary](https://answers.netlify.com/t/netlify-identity-is-staying-feb-2026-reversal-what-changed-whos-affected-and-how-to-proceed/162733)). Use the `@netlify/identity` package. Confirm current status before building. | Codes can be shared; no password reset; we own the security |

Netlify's own site-wide password protection exists but, as far as we know, needs a paid plan (not re-checked in this research); we don't rely on it.

**Owner login for the Agent Console is separate** from client login, with its own password and `role: "owner"` session. A client session must never reach `/console` or `/api/agents/*`.

### Session cookie

- Random session id, stored in Blobs `sessions` with role and expiry; cookie value is `id.hmac(id, SESSION_SECRET)`.
- Cookie flags: `HttpOnly; Secure; SameSite=Strict; Path=/`. Client sessions 30 days; owner sessions 12 hours.
- Logout deletes the Blobs record (so a stolen cookie stops working).

## Suggested repo layout

```
/
├── .claude/agents/          # agent definitions (Markdown + YAML front matter)
├── docs/                    # these research docs
├── netlify/
│   ├── functions/           # auth, download, agents-* (server-only)
│   └── edge-functions/      # gate.ts for /library/* and /console/*
├── scripts/
│   └── build-agents-index.mjs   # reads .claude/agents at build time (file 4)
├── src/
│   ├── content/{articles,trainings,downloads}/
│   ├── pages/  components/  layouts/  styles/
├── public/                  # manifest, icons, sw.js, PUBLIC files only
├── tests/                   # unit, functions, e2e (file 5)
├── netlify.toml
└── package.json
```

### `netlify.toml` (starting point)

```toml
[build]
  command = "npm run build"
  publish = "dist"

[functions]
  directory = "netlify/functions"

[[headers]]
  for = "/*"
  [headers.values]
    Strict-Transport-Security = "max-age=63072000; includeSubDomains; preload"
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
    Permissions-Policy = "camera=(), microphone=(), geolocation=()"
    Content-Security-Policy = "default-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"

[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "no-cache"
```

The CSP's `connect-src 'self'` means the browser can only call our own `/api/*`, never Anthropic or GitHub directly. That backs up the "no secrets in the browser" rule.

## Deploys

- Connect the GitHub repo to Netlify. Every push to `main` triggers a build and deploy. That's how an approved agent commit goes live.
- Netlify **build hooks** (a URL you `POST` to) can trigger a deploy without a commit ([Build hooks](https://docs.netlify.com/build/configure-builds/build-hooks/)). We don't need one for approved commits, but it's useful for "rebuild after uploading a new download". Treat the hook URL as a secret.
- Turn on **deploy previews** for pull requests so bigger agent changes can be reviewed on a preview URL (see file 4, "Safer option").

## Cost

- Netlify Free covers a site like this at low traffic; check credit usage as the client list grows.
- Claude API is pay-per-token; the Agent Console is owner-only, so cost stays small and is capped (file 4).
- GitHub: free.
