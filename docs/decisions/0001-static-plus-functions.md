# 0001. Static PWA on Netlify with Netlify Functions, no other servers
Date: 2026-11-28
Status: accepted

## Context
The Solo Journal serves exclusive content to VIP clients and has an owner-only Agent Console that calls the Claude API and commits to GitHub. The owner wants low cost, low maintenance and no servers to patch. Netlify gives static hosting, Functions (60 s sync, 15 min background), Edge Functions (50 ms CPU) and Blobs (key/value). Sources: `docs/03-architecture.md`, `knowledge/software-architect/docs/platform-constraints.md`.

## Decision
- Static front end (Astro) deployed by Netlify on every push to `main`.
- Netlify Functions are the only place that holds secrets and calls Claude and GitHub.
- An Edge Function gates `/library/*` and `/console/*`.
- Netlify Blobs stores sessions, jobs, proposals, counters and private downloads.
- No database, no other servers, no other paid APIs.

## Alternatives
- **Serverless DB (e.g. Supabase):** more query power, but another vendor and secret; not needed for key/value state.
- **Container server:** full control, but patching and cost; rejected.
- **Native app via Capacitor:** App Store risk (guideline 4.2), not needed for v1.

## Consequences
- Easier: one platform, deploy previews, no servers.
- Harder: 60 s limit (needs streaming, step and background patterns); Blobs is eventually consistent by default (use strong reads for state); `netlify.toml` headers don't apply to functions (they set their own).
- Watch: Netlify credits and Claude spend; Free plan allows only 2 rate-limit rules.
