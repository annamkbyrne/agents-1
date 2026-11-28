# Agent knowledge

Every agent in `.claude/agents/` has a folder here:

```
knowledge/<agent-name>/
  docs/       reference notes taken from official documentation, each with source links
  examples/   2–3 small, correct worked examples of what good looks like
```

Each agent file has a **Before you answer** section telling the agent to read every file in its folder first and prefer it over memory.

## What's here

| Agent | Docs from | Examples |
|---|---|---|
| orchestrator | Claude Code subagents | parallel plan, self-contained brief, routing a Handoff |
| agent-smith | Claude Code subagents + skills | team validator (runs), model agent and skill files |
| software-architect | Netlify limits, Blobs, headers, Astro, MDN | ADR 0001, design note for private downloads |
| api-integration-expert | Claude API + TS SDK, GitHub REST, Netlify Blobs (API catalogue) | Claude client with budgeted retries, SSE parser, agents index builder (all run) |
| pwa-mobile-expert | MDN manifest/service workers/install prompts, web.dev, WebKit | demo PWA site with real icons, manifest checker (runs, and tested offline in Chromium) |
| security-expert | OWASP LLM01/LLM06, session, CSRF and password cheat sheets, GitHub fine-grained tokens | path allow-list, signed sessions + CSRF check, scrypt password hashing (all run) |
| agent-console-engineer | Claude Messages/models/streaming/tool use, GitHub contents/trees/commits/refs | propose_change tool loop, atomic Approve commit (run against fakes) |
| ui-designer-apple-liquid-glass (Sable) | Apple HIG materials, color, typography | tokens.css, contrast checker incl. glass, glass tab bar (runs in a browser) |
| ux-designer-apple-hig (Wren) | Apple HIG tab bars, layout, accessibility, onboarding | approve flow, download button states |
| qa-engineer | Playwright, Vitest | Playwright config, offline + axe specs, bug report |
| netlify-engineer | Netlify functions, env vars, Blobs, headers, edge, limits, rate limits | netlify.toml, edge gate, rate-limited login function (all run) |
| frontend-engineer | Astro content collections, Vitest | content.config.ts + zod schema, search index (run; also built with Astro 7.4) |
| accessibility-specialist | WCAG 2.2 (2.5.8, 2.4.11, 3.3.8), APG dialog, axe | accessible Approve dialog (keyboard-tested), audit report |
| content-strategist | US Census, Gusto | quarter content plan, content brief |
| content-editor | Google style highlights, Diátaxis, Apple onboarding | finished article (passes the schema), download + UX copy |
| code-reviewer | Google eng-practices, OWASP, GitHub trees | blocking review, approve-with-nits review |
| technical-writer | Diátaxis, Google style | token-rotation runbook, rollback how-to |

## Run the examples

```bash
cd knowledge
npm install
npm test                 # Node unit tests (node:test)
npx playwright test --config playwright.config.mjs   # browser checks in Chromium
node agent-smith/examples/validate-team.mjs ..       # validates every agent, skill and knowledge folder
```

Results when these were written (November 2026): 51 Node tests pass; 26 Playwright checks pass (desktop Chromium + Pixel 7 emulation); team validator OK. The front-end example was also built with Astro 7.4.13, and an invalid article correctly failed the build.

Two real problems were found by running the examples, then fixed:
1. The demo service worker page reloaded itself on first install (`qa-engineer/examples/bug-report-example.md`).
2. A 72% glass tint let accent text drop to 3.5:1 over dark images. The tint is now 85% (`ui-designer-apple-liquid-glass/examples/contrast.test.mjs`).

Sources were read in November 2026. Re-check an official page before relying on a limit or version in production code.
