# 0003. The Agent Console is owner-only
Date: 2026-11-29
Status: proposed (needs owner approval and security-expert sign-off)

## Context
The Agent Console spends Claude tokens and can lead to commits on `main`. It is the highest-value target in the app (OWASP LLM01 prompt injection, LLM06 excessive agency; `docs/04-agent-console.md`, "Security model"). Open question 3 in `docs/README.md` assumes only the owner uses it.

## Decision
- Exactly one console user: the owner, who logs in with `OWNER_PASSWORD_HASH` (ADR 0002) and gets a `role: "owner"` session.
- `/console` and `/console/*` pages are gated by the Edge Function (`owner` role claim required, otherwise a redirect to `/login/owner`).
- Every `/api/agents*` and `/api/proposals*` handler calls `requireRole(["owner"])` as the very first step, before parsing the body. No session gives 401. A `client` session gives 403.
- State-changing console calls are `POST` with `Content-Type: application/json`, a matching `Origin` and `Sec-Fetch-Site: same-origin` when present.
- System prompts, tool definitions and the agents index stay server-side (`netlify/functions/_generated/agents.json`, never in `dist/`).
- Agents can only *propose*. Committing needs a separate owner request (ADR 0005).

## Alternatives
- **Clients chat with agents:** more value for clients, but unbounded cost and a much larger prompt-injection surface. Rejected for v1.
- **GitHub OAuth for the owner:** strong identity, but it is an external auth flow with its own app registration and secret. Rejected for v1 (ADR 0002: no external auth service).
- **Multiple owner accounts/roles:** not needed; one owner.

## Consequences
- Easier: one role to check; the security tests are simple (401 without a session, 403 with a client session, on every console endpoint).
- Harder: if the owner loses the password, recovery means setting a new `OWNER_PASSWORD_HASH` in Netlify and redeploying.
- Watch: re-asking for the password (or a TOTP code) on Approve is optional in `docs/04`. Not in v1; the security-expert decides.
