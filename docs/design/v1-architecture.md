# v1 architecture: the build contract

Owner: software-architect (Rowan). Status: **proposed**. Builders follow this exactly. If something here is wrong, raise it in your Handoff; don't work around it.
Decisions: [0001](../decisions/0001-static-plus-functions.md) static + Functions, [0002](../decisions/0002-client-access-codes.md) access codes and sessions, [0003](../decisions/0003-console-owner-only.md) owner-only console, [0004](../decisions/0004-agent-budget.md) agent budget, [0005](../decisions/0005-approve-commits-to-main.md) Approve commits to `main`.
Background: `docs/03-architecture.md`, `docs/04-agent-console.md`, `docs/05-testing-and-accessibility.md`. Tested patterns to port: `knowledge/*/examples/`.

## 1. Repo tree

```
/
├── .claude/                         # agents + skills (deny-listed for the console)
├── .env.example                     # variable NAMES only, no values
├── .gitignore                       # node_modules, dist, .netlify, .env*, !.env.example, netlify/functions/_generated
├── .nvmrc                           # 24
├── astro.config.mjs
├── netlify.toml
├── package.json  package-lock.json
├── tsconfig.json
├── vitest.config.ts
├── playwright.config.ts
├── docs/
│   ├── decisions/NNNN-*.md
│   ├── design/v1-architecture.md    # this file
│   └── security/threat-model.md     # security-expert
├── netlify/
│   ├── edge-functions/
│   │   └── gate.ts                  # /library, /library/*, /console, /console/*
│   └── functions/
│       ├── login.mts                # POST /api/login              (rate-limit rule 1)
│       ├── logout.mts               # POST /api/logout
│       ├── session.mts              # GET  /api/session
│       ├── download.mts             # GET  /api/download/:slug
│       ├── stats-view.mts           # POST /api/stats/view
│       ├── console-api.mts          # all /api/agents*, /api/proposals* except job status (rate-limit rule 2)
│       ├── agents-job-status.mts    # GET  /api/agents/jobs/:id     (polled; outside rule 2)
│       ├── agents-job-background.mts# background, internal only
│       ├── housekeeping.mts         # scheduled @daily: delete expired sessions, old counters
│       ├── _console/                # console route handlers (plain modules, NOT functions)
│       │   ├── agents.ts  approve.ts  budget.ts  chat.ts  conversation.ts  deadline.ts  job-runner.ts
│       │   ├── jobs.ts  proposals.ts  route.ts  step.ts  turn.ts
│       ├── _lib/                    # shared modules (section 5). Never add index.ts or _lib.ts here
│       └── _generated/agents.json   # build output, git-ignored, bundled into functions
├── scripts/
│   ├── build-agents-index.mjs       # port of api-integration-expert example
│   ├── build-search-index.mjs       # writes dist/search-index.json + dist/library/search-index.json
│   ├── stamp-sw.mjs                 # replaces __BUILD_VERSION__ in dist/sw.js with COMMIT_REF
│   ├── hash-secret.mjs              # owner CLI: stdin → scrypt hash (password or access code)
│   └── upload-download.mjs          # owner CLI: puts a file into Blobs "files" (owner's own Netlify token)
├── src/
│   ├── content.config.ts
│   ├── content/
│   │   ├── schema.ts                # zod schemas (port of content-schema.mjs)
│   │   ├── articles/*.md  trainings/*.md  downloads/*.md
│   ├── layouts/   components/   styles/   scripts/      # scripts/: sw-register.ts, install-hint.ts, logout.ts
│   └── pages/
│       ├── index.astro  offline.astro  404.astro
│       ├── login/index.astro        # client login
│       ├── login/owner.astro        # owner login
│       ├── library/index.astro
│       ├── library/articles/[id].astro  library/trainings/[id].astro  library/downloads/[id].astro
│       └── console/index.astro      # console island(s)
├── public/
│   ├── manifest.webmanifest  sw.js  icons/*.png  images/
└── tests/
    ├── helpers/                     # memory-blobs.ts, fake-context.ts, sign-cookie.ts, env.ts
    ├── fixtures/claude/*.sse|*.json  fixtures/github/*.json
    ├── unit/  functions/  e2e/      # *.test.ts (Vitest) / *.spec.ts (Playwright)
    └── dist/                        # post-build scans (secrets, private files, prompts)
```

Netlify treats a subfolder of `netlify/functions/` as a function if it contains `index.*` or `<folder>.*`. `_lib/`, `_console/` and `_generated/` must never contain such a file.

## 2. Root `package.json`

```json
{
  "name": "the-solo-journal",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22.23.4" },
  "scripts": {
    "dev": "astro dev",
    "build": "node scripts/build-agents-index.mjs . && astro build && node scripts/build-search-index.mjs && node scripts/stamp-sw.mjs",
    "preview": "astro preview --port 4321",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:dist": "vitest run --dir tests/dist",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "astro": "7.4.13",
    "zod": "4.6.7",
    "yaml": "2.9.1",
    "@netlify/functions": "6.1.2",
    "@netlify/blobs": "11.1.12",
    "@anthropic-ai/sdk": "1.14.0"
  },
  "devDependencies": {
    "vitest": "5.1.2",
    "@playwright/test": "1.63.0",
    "@axe-core/playwright": "4.14.1",
    "typescript": "7.0.2",
    "@netlify/edge-functions": "4.0.4",
    "@types/node": "<verify version>"
  }
}
```

- Versions without a note were checked on registry.npmjs.org on 2026-11-29. Pin exact versions (no `^`) and commit `package-lock.json`.
- **Node:** `astro@7.4.13` declares `node >=22.23.4`, which is stricter than the ≥ 22.12 in the brief (Vitest 5 and `@netlify/*` need ≥ 22.12.0). So `engines` is `>=22.23.4` and `.nvmrc` is `24`, which satisfies all of them. The netlify-engineer sets the same version for builds and functions.
- **Verify:** `typescript@7.0.2` is the native compiler. If `tsc --noEmit` or any tool needs the TS 5 JS API, pin the latest 5.x instead. `@types/node`: pin the 24.x line. `@netlify/edge-functions` provides types only. After install, `npm ls vite` should show one Vite (Astro 7 and Vitest 5 both bring it).
- **Build chain (`netlify.toml` is the source of truth):** `node scripts/check-build-env.mjs && npm run typecheck && npm test && npm run build && npm run scan:functions && npm run security:scan`. `scan:functions` (`node scripts/scan-function-secrets.mjs .`) scans `netlify/**`, including `_generated/agents.json`, for secret shapes. `security:scan` is `npm run test:dist` (dist secret, prompt and private-content scans). Any failure stops the deploy.
- `build` order: agents index first (functions bundle it), then Astro, then the search index (reads content, writes into `dist/`), then the SW version stamp (the 4th step, which the `static-site-generation` skill requires).
- `test` runs `tests/unit` and `tests/functions` and excludes `tests/e2e` and `tests/dist`. CI runs: `npm ci && npm run typecheck && npm test && npm run build && npm run test:dist && npm run test:e2e`.
- ESLint and Prettier are deferred (no new deps in wave 1). `typecheck` blocks CI.

`tsconfig.json`: `extends: "astro/tsconfigs/strict"`, plus `"allowImportingTsExtensions": true`, `"noEmit": true`, `"types": ["node"]`. Imports between our TS files use explicit `.ts` extensions (`import { requireRole } from "./_lib/auth.ts"`). Netlify's esbuild bundler and Vitest both resolve them. The netlify-engineer confirms this on the first deploy preview.

`astro.config.mjs`: `output: "static"`, `build: { inlineStylesheets: "never", format: "directory" }`, `vite: { build: { assetsInlineLimit: 0 } }`. This keeps every script and style in a file, so the CSP (`default-src 'self'`, no `unsafe-inline`) holds. An e2e test fails on any CSP violation in the console log.

## 3. `/api` endpoints

Common rules (`api-design` skill): role check first; `POST` needs JSON, `Origin` must be allowed and `Sec-Fetch-Site` must be `same-origin` when present (else 403); zod `.strict()` bodies; body ≤ 16 KB unless stated; every response carries `cache-control: no-store` and `x-content-type-options: nosniff`. Errors are `{ "error": { "code", "message" }, "requestId" }` with status 400/401/403/404/409/429/500/503. Never return stack traces, env values or upstream bodies.

**Netlify rate-limit rules (Free plan: 2):** rule 1 is on `login.mts` (10 per 60 s per IP+domain). Rule 2 is on `console-api.mts` (30 per 60 s per IP+domain). Rules attach per function, so all console routes except job polling share one function with a `path` array, dispatching to `_console/*`. Polling every 3 s would use 20 of the 30 per minute by itself, so `agents-job-status.mts` sits outside rule 2. It is owner-only and costs one Blobs read.

| Path | Method | Function / type | Role | Limits | Request | Response (200 unless noted) |
|---|---|---|---|---|---|---|
| `/api/login` | POST | `login` sync | public | rule 1; lockout 5 fails/IP/15 min → 429 `locked` | `{role:"client",code}` or `{role:"owner",password}` (≤ 200 chars each; 1 KB body) | `{ok:true,role}` + Set-Cookie ×2 (**no `next`**; the login page picks the destination with `safeNext`); 400, 401 `invalid_login`, 403, 429 |
| `/api/logout` | POST | `logout` sync | any session | n/a | `{}` | `{ok:true}`, clears both cookies, deletes `sess_*` |
| `/api/session` | GET | `session` sync | any session | n/a | none | `{role,clientId?,expiresAt}` + refreshed role claim; 401 clears cookies |
| `/api/download/:slug` | GET | `download` streaming | client, owner | ≤ 20 MB | slug `^[a-z0-9-]+$` | file stream with `content-disposition: attachment`, `cache-control: private, no-store`; 401, 404 |
| `/api/stats/view` | POST | `stats-view` sync | client, owner | n/a | `{slug, type}`; `type` is `article` \| `training` \| `download` | `204` (counter `views:<type>:<slug>`) |
| `/api/agents` | GET | `console-api` sync | owner | rule 2 | none | `{agents:[{id,name,personality,description,model,excerpt}]}` (no prompts, no skills) |
| `/api/agents/budget` | GET | `console-api` sync | owner | rule 2 | none | `{date,messages,messageLimit,tokens,tokenLimit}` |
| `/api/agents/chat` | POST | `console-api` **streaming** | owner | rule 2; budget; ≤ 50 s | `{agentId,conversationId?,message}` (message ≤ 8,000 chars) | `text/event-stream`: `meta{conversationId,requestId}`, `delta{text}`, `proposal{id,title,fileCount,flags}`, `blocked{reason}` (denied \| invalid \| not_found \| failed), `done{stopReason,usage,proposalIds,canContinue}`, `continue{pendingTools}` (50 s ran out; `pendingTools:true` means tools wait for the next `/step`), `error{code,message}`. Errors before the stream starts are JSON |
| `/api/agents/step` | POST | `console-api` sync | owner | rule 2; budget; 10 rounds/turn; ≤ 55 s | `{agentId,conversationId,message?}` | `{conversationId,stopReason,messages:[DisplayMessage],proposalIds:[],usage}`. `stopReason` is Claude's, or `time_limit` (partial reply not saved; browser offers Continue). The browser calls again while `stopReason==="tool_use"` |
| `/api/agents/jobs` | POST | `console-api` sync | owner | rule 2; one running job | `{agentId,task}` (task ≤ 8,000) | `201 {jobId}`; 409 `job_running` |
| `/api/agents/jobs/:id/resume` | POST | `console-api` sync | owner | rule 2 | `{}` | `202 {jobId}`; 409 unless `paused` |
| `/api/agents/jobs/:id` | GET | `agents-job-status` sync | owner | none (cheap) | none | `{id,agentId,status,progress:[{at,text}],proposalIds,usage,error?}`; `status` is `queued`, `running`, `paused`, `done`, `stopped` (10 tool rounds) or `failed` |
| `/api/internal/agent-job` | POST | **background** (`agents-job-background.mts`) | internal | 15 min, pause at 13 | `{jobId}` + header `x-sj-job-sig: <token>` | empty `202` (by Netlify). Custom path, so no default `/.netlify/functions/` URL reaches it |
| `/api/proposals` | GET | `console-api` sync | owner | rule 2 | `?status=pending\|committed\|rejected\|stale` | `{proposals:[{id,title,agentId,status,createdAt,fileCount}]}` |
| `/api/proposals/:id` | GET | `console-api` sync | owner | rule 2 | none | `{proposal, files:[{path,action,oldContent:string\|null,newContent:string\|null,flags:string[]}]}` (old content read from GitHub at `baseSha`) |
| `/api/proposals/:id/approve` | POST | `console-api` sync | owner | rule 2; lockout (429 `locked`) | `{confirmBaseSha, password}` (password step-up; 403 `invalid_login` if wrong) | `{status:"committed",commitSha,commitUrl}`; 409 `already_decided` / `stale`; 400 `rejected_paths`. Its own 45 s deadline |
| `/api/proposals/:id/reject` | POST | `console-api` sync | owner | rule 2 | `{reason?}` (≤ 500) | `{status:"rejected"}`; 409 `already_decided` |

Other public error codes: `bad_request`, `unauthorized`, `forbidden`, `not_found`, `rate_limited`, `budget_exhausted`, `upstream_unavailable`, `internal`.

Background invocation: `POST /api/agents/jobs` writes `job_<id>` (`queued`), takes `lock_job`, then `await fetch(origin + "/api/internal/agent-job", …)` with `x-sj-job-sig = HMAC-SHA256(SESSION_SECRET, "job:" + jobId + "." + expMs)`, where the token is `"job:<id>.<exp>"` and is valid for 60 s. The background function rejects a bad or expired token, or a job that isn't `queued` or `paused`.

Login: the body may still carry an optional `next` string, but the server ignores it. The destination is chosen on the client by `safeNext` (`src/pages/login/_next.ts`). This makes it idempotent under Netlify's 1 min and 2 min retries (`docs/04` §5). The netlify-engineer verifies that the default URL works for a `-background` file with `config.background`.

## 4. Blobs stores

All stores are site-wide (`getStore`), never `getDeployStore`. Ids are `crypto.randomUUID()` unless stated.

| Store | Consistency | Key | Value |
|---|---|---|---|
| `sessions` | strong | `sess_<sha256(id)>`: base64url of SHA-256 of the cookie's raw id (32 random bytes, base64url). The raw id is never stored or logged | `{role:"client"\|"owner", clientId?:string, createdAt, lastSeen, expiresAt, idleMs}` (epoch ms). `lastSeen` is written at most every 5 min |
| `jobs` | strong | `conv_<id>` | `{id, agentId, messages: Anthropic.MessageParam[], toolRounds, usage:{input,output}, createdAt, updatedAt}`. Refused when longer than 400,000 chars |
| `jobs` | strong | `job_<id>` | `{id, agentId, task, status:"queued"\|"running"\|"paused"\|"done"\|"stopped"\|"failed", progress:[{at,text}], messages, proposalIds, usage, attempt, startedAt?, updatedAt, error?:{code,message}}`. `stopped` means 10 tool rounds were used |
| `jobs` | strong | `lock_job` | `{jobId, at}`; created `onlyIfNew`; deleted when the job ends; ignored if `at` is older than 16 min |
| `proposals` | strong | `prop_<id>` | `{id, status:"pending"\|"approving"\|"committed"\|"rejected"\|"stale", agentId, title, summary, files:[{path,action,content?}], baseSha, source:{conversationId?\|jobId?}, createdAt, audit:[{at,action,by}], commitSha?, commitUrl?, lastError?}`. Status changes use `onlyIfMatch` |
| `ratelimits` | strong | `owner:agents:<yyyy-mm-dd>` (UTC) | `{messages, inputTokens, outputTokens, updatedAt}` |
| `ratelimits` | strong | `login:<ipHash>` (ipHash = HMAC(SESSION_SECRET,"ip:"+ip), base64url, first 22 chars) | `{failures:number[] /* last 5 epoch ms */, lockedUntil?}` |
| `files` | eventual | `dl_<slug>` | binary; metadata `{contentType, filename, sizeKb}` (≤ 2 KB). Written only by `scripts/upload-download.mjs` |
| `stats` | eventual | `views:<type>:<slug>` (type is `article`, `training` or `download`), `downloads:<slug>` | `{count}` (approximate; no personal data) |

`housekeeping.mts` (scheduled, 30 s) deletes `sess_*` past `expiresAt`, `login:*` older than 1 day, `owner:agents:*` older than 90 days, and `conv_*`/`job_*` older than 90 days. It uses paginated `list({prefix})` and stops at 25 s.

## 5. Shared modules: `netlify/functions/_lib/`

Pure where possible; every external dependency is injected through `Deps`, so tests never need Netlify. Ports: session/csrf/auth from `security-expert/examples/{session,password-hash}.mjs`; allowlist from `security-expert/examples/allow-list.mjs`; claude/sse from `api-integration-expert/examples/*`; github/proposals from `agent-console-engineer/examples/approve-commit.mjs`; tools from `tool-loop.mjs`.

```ts
// env.ts: the only file that reads process.env
export interface Env {
  ANTHROPIC_API_KEY?: string; GITHUB_TOKEN?: string; GITHUB_REPO: string; GITHUB_BRANCH: string;
  SESSION_SECRET: string; OWNER_PASSWORD_HASH?: string; CLIENT_ACCESS_CODES_HASH: Record<string, string>;
  AGENT_DAILY_TOKEN_BUDGET: number; SITE_URL?: string;
}
export function readEnv(source?: Record<string, string | undefined>): Env; // throws if SESSION_SECRET < 32 chars; never logs values

// blobs.ts
export interface KV {
  get(key: string, opts: { type: "json" }): Promise<unknown | null>;
  getWithMetadata(key: string, opts?: { type: "json" }): Promise<{ data: unknown; etag: string; metadata: Record<string, unknown> } | null>;
  setJSON(key: string, value: unknown, opts?: { onlyIfMatch?: string; onlyIfNew?: boolean }): Promise<{ modified: boolean; etag?: string }>;
  delete(key: string): Promise<void>;
  list(opts: { prefix: string }): Promise<{ blobs: { key: string; etag: string }[] }>;
}
export type StoreName = "sessions" | "jobs" | "proposals" | "ratelimits" | "files" | "stats";
export interface FilesStore {
  getWithMetadata(key: string, opts: { type: "stream" }): Promise<{ data: ReadableStream; metadata: { contentType: string; filename: string; sizeKb: number } } | null>;
}
export type Stores = Record<Exclude<StoreName, "files">, KV> & { files: FilesStore };
export function openStores(): Stores;                 // getStore({ name, consistency }) per section 4
export async function updateJSON<T>(kv: KV, key: string, fn: (cur: T | null) => T, retries?: number): Promise<T>; // CAS loop

// http.ts
export interface Deps { env: Env; stores: Stores; fetch: typeof fetch; now: () => number; }
export function defaultDeps(): Deps;
export const BASE_HEADERS: Record<string, string>;  // no-store, nosniff, referrer-policy
export function json(status: number, body: unknown, ctx: { requestId?: string }): Response;
export function apiError(status: number, code: ErrorCode, message: string, ctx: { requestId?: string }): Response;
export async function readJson<T>(req: Request, schema: import("zod").ZodType<T>, maxBytes?: number): Promise<{ ok: true; data: T } | { ok: false; response: Response }>;
export type ErrorCode = "bad_request" | "unauthorized" | "forbidden" | "not_found" | "already_decided" | "stale" | "job_running"
  | "rejected_paths" | "invalid_login" | "locked" | "rate_limited" | "budget_exhausted" | "upstream_unavailable" | "internal";

// csrf.ts
export function allowedOrigins(req: Request, env: Env): string[];        // new URL(req.url).origin + env.SITE_URL
export function isSameOriginJsonPost(req: Request, origins: string[]): boolean;

// session.ts (node:crypto; output must match gate.ts byte for byte)
export const SESSION_COOKIE = "__Host-sj_session";
export const ROLE_COOKIE = "__Host-sj_role";
export type Role = "client" | "owner";
export interface SessionRecord { role: Role; clientId?: string; createdAt: number; lastSeen: number; expiresAt: number; idleMs: number; }
export function newSessionId(): string;
export function signSessionId(id: string, secret: string): string;              // "<id>.<mac>"
export function verifySessionCookie(value: string | undefined, secret: string): string | null;
export function signRoleClaim(role: Role, expMs: number, secret: string): string; // "<role>.<exp>.<mac>"
export function roleClaimExpiry(rec: SessionRecord, now: number): number;      // min(expiresAt, now + 24 h client | 30 min owner)
export function newSessionRecord(role: Role, clientId: string | undefined, now: number): SessionRecord;
export function isSessionAlive(rec: SessionRecord | null, now: number): boolean;
export async function createSession(deps: Deps, ctx: Context, role: Role, clientId?: string): Promise<void>; // writes Blobs + both cookies
export async function destroySession(deps: Deps, ctx: Context): Promise<void>;

// auth.ts
export async function hashSecret(plain: string): Promise<string>;              // "scrypt$16384$8$5$<salt>$<hash>"
export async function verifySecret(plain: string, stored: string): Promise<boolean>;
export async function verifyOwnerPassword(password: string, env: Env): Promise<boolean>;
export async function verifyClientCode(code: string, env: Env): Promise<{ ok: true; clientId: string } | { ok: false }>; // dummy scrypt on unknown id
export async function requireRole(req: Request, ctx: Context, deps: Deps, roles: Role[]):
  Promise<{ ok: true; sessionId: string; session: SessionRecord } | { ok: false; response: Response }>; // 401 / 403; refreshes role claim
export async function isLoginLocked(deps: Deps, ip: string): Promise<boolean>;
export async function recordLoginFailure(deps: Deps, ip: string): Promise<void>;
export async function clearLoginFailures(deps: Deps, ip: string): Promise<void>;

// allowlist.ts
export const LIMITS: { maxFiles: 20; maxFileBytes: 204800; maxTotalBytes: 1048576 };
export type ProposedFile = { path: string; action: "create" | "update" | "delete"; content?: string };
export function checkPath(path: unknown): string | null;                         // null = allowed, else reason
export function checkProposal(files: unknown): { ok: true } | { ok: false; errors: string[] };
export function riskFlags(file: ProposedFile): string[];                         // "outside-content", "external-link", "script-tag"

// agents.ts
export interface AgentDef { id: string; name: string; personality: string; description: string; model: string; skills: string[]; excerpt: string; system: string; }
// name: first name from "## Your name and personality"; personality: one line, without the "introduce yourself" instruction.
// publicView() and GET /api/agents expose id, name, personality, description, model, excerpt. Never system or skills.
export function loadAgents(): AgentDef[];                                        // imports ../_generated/agents.json
export function getAgent(id: string): AgentDef | null;
export function publicView(a: AgentDef[]): Omit<AgentDef, "system">[];

// claude.ts (wraps @anthropic-ai/sdk; fetch injected so recorded fixtures work)
export function createClaude(deps: Pick<Deps, "env" | "fetch">, opts?: { timeoutMs?: number; maxRetries?: number }): Anthropic; // maxRetries 2, timeout 50 s
export function toPublicError(err: unknown): { status: number; code: ErrorCode; message: string };
export const CHAT_MAX_TOKENS = 4096, JOB_MAX_TOKENS = 16000;

// sse.ts
export function encodeSSE(event: string, data: unknown): Uint8Array;
export function createSSEStream(): { stream: ReadableStream<Uint8Array>; send(event: string, data: unknown): void; close(): void };
export const SSE_HEADERS: Record<string, string>;                                // text/event-stream, no-store, nosniff
export function parseSSE(stream: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: unknown }>; // tests + fixtures

// github.ts
export const GH_API_VERSION: string;                                             // "2026-03-10" (api-integration-expert verifies)
export interface GitHub {
  getHeadSha(branch: string): Promise<string>;
  getFile(path: string, ref: string): Promise<string | null>;                    // null on 404
  listFiles(dir: string, ref: string): Promise<string[]>;
  commitFiles(a: { branch: string; parentSha: string; files: ProposedFile[]; message: string }):
    Promise<{ ok: true; commitSha: string; commitUrl: string } | { ok: false; reason: "stale" }>; // base_tree + force:false
}
export function createGitHub(deps: Pick<Deps, "env" | "fetch">): GitHub;
export class GitHubError extends Error { status: number; }

// proposals.ts
export async function createProposal(deps: Deps, input: { agentId: string; title: string; summary: string; files: ProposedFile[]; baseSha: string; source: object }): Promise<{ ok: true; id: string } | { ok: false; errors: string[] }>;
export async function approveProposal(deps: Deps, gh: GitHub, id: string, confirmBaseSha: string):
  Promise<{ status: "committed"; commitSha: string; commitUrl: string } | { status: "stale" | "already_decided" | "not_found" } | { status: "rejected_paths"; errors: string[] }>;
export async function rejectProposal(deps: Deps, id: string, reason?: string): Promise<{ status: "rejected" | "already_decided" | "not_found" }>;

// tools.ts
export const PROPOSE_CHANGE_TOOL: Anthropic.Tool;  export const READ_FILE_TOOL: Anthropic.Tool;  export const LIST_FILES_TOOL: Anthropic.Tool;
export async function runToolCalls(deps: Deps, gh: GitHub, agentId: string, blocks: Anthropic.ToolUseBlock[], source: object):
  Promise<{ results: Anthropic.ToolResultBlockParam[]; proposalIds: string[] }>;   // allow-list on reads too

// budget.ts
export const DAILY_MESSAGE_LIMIT = 200;
export function budgetKey(now: number): string;                                  // "owner:agents:YYYY-MM-DD" (UTC)
export async function checkAndCountMessage(deps: Deps): Promise<{ ok: true } | { ok: false; response: Response }>; // 429 budget_exhausted
export async function recordUsage(deps: Deps, usage: { input_tokens: number; output_tokens: number }): Promise<void>;
export async function getBudget(deps: Deps): Promise<{ date: string; messages: number; messageLimit: number; tokens: number; tokenLimit: number }>;
```

Every function file has the same shape, so tests import `makeHandler`:

```ts
export function makeHandler(deps: Deps) { return async (req: Request, ctx: Context): Promise<Response> => { /* … */ }; }
export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);
export const config: Config = { path: "/api/…", method: "…" };
```

`netlify/edge-functions/gate.ts` is a Deno port of `netlify-engineer/examples/gate.mjs`. It uses Web Crypto and `Netlify.env.get` and imports nothing from `_lib`. Its config is `path: "/*"`, so it sees every request: public paths return `context.next()` at once, and `/library/*` and `/console/*` (anything not clearly `/library`) are checked. It redirects a failed check to `/login?next=` or `/login/owner?next=`. The server never uses `next`; the login page's single client-side function `safeNext` (`src/pages/login/_next.ts`) accepts only a same-origin path that starts with a single `/`, and it is role-aware. Because `SameSite=Strict` cookies aren't sent on a cross-site navigation (for example an email link), the login pages first call `GET /api/session` and, if a session exists, go straight to `next`. A shared test checks that a claim signed by `session.ts` verifies in `gate.ts`.

## 6. Caching

| Cache | Name | Contents | Strategy |
|---|---|---|---|
| SW shell | `shell-<COMMIT_REF>` | `/`, `/offline/`, CSS/JS under `/_astro/`, manifest, icons | precache, cache-first |
| SW pages | `pages-<COMMIT_REF>` | `/library/**` pages and `/library/search-index.json` | stale-while-revalidate; **deleted on logout** (`CLEAR_PRIVATE` message) and on activate of a new version |

**Never cached** by the SW (straight to the network): any non-GET request, other origins, `/api/*` (including downloads), `/login*`, `/console*`, `/sw.js`.
HTTP headers: `/_astro/*` gets `public, max-age=31536000, immutable`; `/sw.js` gets `no-cache`; gated pages get `private, no-store` (set by the gate); functions set `no-store`. `stamp-sw.mjs` replaces `__BUILD_VERSION__` with `COMMIT_REF`, falling back to `dev-<epoch>` locally.

## 7. Environment variables

Set in the Netlify UI with scope **Functions** (secrets marked secret). Nothing goes in `netlify.toml`, and nothing uses a `PUBLIC_` prefix. The one exception is `SITE_URL`, which is also scoped to **Builds** so that `check-build-env.mjs` can see it. Every secret stays out of the build: `check-build-env.mjs` fails the build if a secret name is set there. The guard is the first step of the build chain in section 2. The full owner setup is in `docs/setup-netlify.md`.

| Variable | Read by | Value |
|---|---|---|
| `ANTHROPIC_API_KEY` | claude.ts | secret |
| `GITHUB_TOKEN` | github.ts | fine-grained PAT, this repo, Contents RW |
| `GITHUB_REPO` | github.ts | `annamkbyrne/agents-1` |
| `GITHUB_BRANCH` | github.ts | `main` |
| `SESSION_SECRET` | session.ts, gate.ts (the Functions scope covers Edge Functions too) | ≥ 32 random bytes, base64url. Also signs the job token and the login-lockout key |
| `OWNER_PASSWORD_HASH` | auth.ts | `scrypt$16384$8$5$…` |
| `CLIENT_ACCESS_CODES_HASH` | auth.ts | JSON `{clientId: hash}` |
| `AGENT_DAILY_TOKEN_BUDGET` | budget.ts | default `200000` |
| `SITE_URL` | csrf.ts, job callbacks | Canonical origin (CSRF allow-list). **Required in production builds.** Scopes **Builds and Functions** (not a secret). `check-build-env.mjs` fails a production build without it || `URL`, `DEPLOY_PRIME_URL`, `CONTEXT`, `COMMIT_REF` | Netlify-provided (build) | read-only; `COMMIT_REF` is used by stamp-sw |

Deploy-preview context gets **different** values for `SESSION_SECRET`, `OWNER_PASSWORD_HASH` and `CLIENT_ACCESS_CODES_HASH` (test hashes), and no `GITHUB_TOKEN`, so previews can't commit. Approve returns 503 `upstream_unavailable` there.

## 8. Testing without Netlify

- **Unit and function tests (Vitest, Node):** call `makeHandler(deps)(new Request(...), fakeContext(...))` directly.
  - `tests/helpers/memory-blobs.ts`: a TypeScript port of `agent-console-engineer/examples/memory-blobs.mjs` with `list({prefix})` added and the same etag semantics.
  - `tests/helpers/fake-context.ts`: `fakeContext({ cookies?, ip?, params?, requestId? })` with `cookies.get/set/delete` (records Set-Cookie) and `waitUntil` (collects promises; tests `await ctx.settled()`).
  - `fetch` is injected. Claude and GitHub replies come from `tests/fixtures/` (the recorded set in `docs/05`).
  - `gate.ts` is unit-tested with a `globalThis.Netlify` stub and Node's Web Crypto.
  - Fake env values (`sk-ant-test-…`, `github_pat_test…`, a 32-char secret). Every function test asserts that no response body, header or log line contains them.
- **Post-build (`npm run test:dist`):** scan `dist/` for the fake secret values and for agent system-prompt text. Confirm that it contains no private download files (`.pdf`, `.docx`, `.xlsx`) and no `agents.json`, and that `dist/library/search-index.json` exists only under `/library/`.
- **E2E (Playwright):** `webServer: { command: "npm run preview", url: "http://localhost:4321" }` against the built `dist/`. Projects: `chromium-desktop`, `mobile-chrome` (Pixel 7), `mobile-webkit` (iPhone 15, layout only; the SW and offline tests run on Chromium only). axe runs on every page in light and dark.
  - **Which pages need a session:** `/library/**` (client or owner) and `/console/**` (owner). `astro preview` has no Edge gate and no functions, so these pages render without a session. Their API calls are mocked with `page.route("**/api/**", …)` from the same fixtures.
  - **No bypass ships in code.** The gate itself is covered by unit tests. For a real gated run, `npm run test:e2e -- --grep @gated` targets `netlify dev` (or a deploy preview through `BASE_URL`). `tests/helpers/sign-cookie.ts` mints a `__Host-sj_role` claim with the **local/preview test** `SESSION_SECRET`, enough for the gate. API calls in that mode log in through the real `/login` form with preview-only test credentials from CI secrets.

## 9. File ownership

| Owner | Files |
|---|---|
| netlify-engineer | `netlify.toml`, `package.json` scripts and pins (with this doc), `.nvmrc`, `.env.example`, `tsconfig.json`, `netlify/edge-functions/gate.ts`, `login.mts`, `logout.mts`, `session.mts`, `download.mts`, `stats-view.mts`, `housekeeping.mts`, `_lib/{env,blobs,http,csrf,session,auth}.ts`, `scripts/{hash-secret,upload-download}.mjs` |
| api-integration-expert | `_lib/{claude,sse,github,agents}.ts`, `scripts/build-agents-index.mjs`, `tests/fixtures/{claude,github}/**` |
| agent-console-engineer | `console-api.mts`, `agents-job-status.mts`, `agents-job-background.mts`, `_console/**`, `_lib/{allowlist,proposals,tools,budget}.ts`, `src/pages/console/**`, `src/components/console/**` |
| frontend-engineer | `astro.config.mjs`, `src/content.config.ts`, `src/content/schema.ts`, `src/{layouts,components,styles}/**` (except console), `src/pages/**` (except console), `scripts/build-search-index.mjs` |
| pwa-mobile-expert | `public/{manifest.webmanifest,sw.js,icons/**}`, `src/pages/offline.astro`, `src/scripts/{sw-register,install-hint,logout}.ts`, `scripts/stamp-sw.mjs` |
| content-editor | `src/content/{articles,trainings,downloads}/*.md`, UI microcopy reviewed in place |
| qa-engineer | `tests/**` (except fixtures), `vitest.config.ts`, `playwright.config.ts` |
| security-expert | reviews `auth/session/csrf/allowlist.ts` and `gate.ts` before merge; owns `docs/security/threat-model.md` |
| software-architect | `docs/design/**`, `docs/decisions/**` |

Changing a signature in section 5 needs a note in your Handoff and an update to this doc before other builders depend on it.

## 10. Budgets and risks

- Performance: ≤ 100 KB JS gzipped per page (console ≤ 200 KB), CSS ≤ 50 KB, LCP < 2.5 s, CLS < 0.1, at most 2 blurred layers. The Anthropic SDK is server-only and must never be imported from `src/`.
- Time: chat stream ends with `continue` at 50 s; step aborts the Claude call at 50 s; jobs checkpoint after every Claude call and pause at 13 min.
- Risks to verify: (1) that code-based rate-limit rules count per function; (2) the background function's URL and path config; (3) the Astro inline-script/style settings against the CSP; (4) `.ts`-extension imports in the Netlify bundler; (5) the 4 KB env limit as the client list grows (ADR 0002).
