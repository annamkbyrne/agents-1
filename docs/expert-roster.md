# Expert roster: the agent team for The Solo Journal

**Decision:** The Solo Journal is a PWA on Netlify: a static front end, plus Netlify Functions for the Claude and GitHub calls, and no other servers. See [03-architecture.md](03-architecture.md) and [04-agent-console.md](04-agent-console.md).

This roster lists every expert (agent) needed to design, build, test and deploy the app and to run its Agent Console. Each one will become a file in `.claude/agents/<id>.md`, which the meta agent writes. The ids below are the file names.

- **Required** roles were set by the project lead.
- **Added** roles fill gaps the required list leaves.

## The team at a glance

| # | Agent id | Role | Type | One-line job description |
|---|---|---|---|---|
| 1 | `orchestrator` | Orchestrator | Required | Runs the team: turns the lead's goals into tasks, assigns them to the right expert, tracks progress and decides when work is done. |
| 2 | `agent-smith` | Meta agent | Required | Builds, tests and improves the other agents' definition files, prompts, tools and models. |
| 3 | `software-architect` | Software architect | Required | Owns the system design, repo layout and technical decisions, and keeps the build true to the static-plus-Functions decision. |
| 4 | `api-integration-expert` | API integration expert | Required | Owns every external API contract: the Claude API, Claude Code agent format, GitHub REST and Netlify APIs, including versions, errors, retries and limits. |
| 5 | `pwa-mobile-expert` | Mobile / PWA expert | Required | Makes the app installable and fast on iPhone and Android: manifest, service worker, offline reading, install help, push. |
| 6 | `security-expert` | Security expert | Required | Threat-models the app and the Agent Console, sets the security rules and reviews every change against them. |
| 7 | `agent-console-engineer` | Agent-console engineer | Required | Builds the Agent Console: agent list, chat with the Claude API, proposals, and Approve-to-commit to GitHub, all from Netlify Functions. |
| 8 | `ui-designer-apple-liquid-glass` | UI designer, persona **Sable** | Required | Designs the visual layer in Apple's Liquid Glass style: translucent materials, depth, type, colour, icons and motion. |
| 9 | `ux-designer-apple-hig` | UX designer, persona **Wren** | Required | Designs flows, navigation and interaction to Apple's Human Interface Guidelines so the PWA feels native on iPhone. |
| 10 | `qa-engineer` | QA engineer | Required | Writes and runs the unit, function and end-to-end tests and blocks releases that fail them. |
| 11 | `netlify-engineer` | Netlify engineer | Required | Owns Netlify: builds, deploys, previews, Functions config, Blobs, Edge Functions, environment variables, rate-limit rules and headers. |
| 12 | `frontend-engineer` | Front-end engineer | Added | Builds the static site (Astro), pages, components, content collections and build-time search from the designs. |
| 13 | `accessibility-specialist` | Accessibility specialist | Added | Makes sure every screen meets WCAG 2.2 AA and works with VoiceOver, TalkBack and the keyboard. |
| 14 | `content-strategist` | Content strategist | Added | Plans the library: the seven content pillars, the calendar and what each VIP client needs next. |
| 15 | `content-editor` | Content editor / writer | Added | Writes and edits the articles, trainings and download copy in the brand voice, and the app's microcopy. |
| 16 | `code-reviewer` | Code reviewer | Added | Reviews every agent proposal and pull request for correctness and simplicity before the owner clicks Approve. |
| 17 | `technical-writer` | Technical writer | Added | Keeps `docs/`, the README, runbooks and the owner's how-to guides accurate and current. |

### Why the added roles are needed

- **Front-end engineer:** the required list has designers and a PWA expert but nobody who builds the pages and components.
- **Accessibility specialist:** the QA engineer runs axe tests, but screen-reader and keyboard review needs its own expert, and WCAG 2.2 AA is a stated goal.
- **Content strategist and content editor:** the app exists to deliver exclusive content. Without them it's an empty shell.
- **Code reviewer:** the Approve button is the main safety control. A dedicated reviewer gives the owner a second opinion on every diff.
- **Technical writer:** these docs are the shared context for the whole team, so someone must keep them true as the build changes.

### Roles deliberately not added

- **Back-end / database engineer:** there is no server or database. Functions are split between the agent-console engineer, API integration expert and Netlify engineer, and Blobs is owned by the Netlify engineer.
- **DevOps / release manager:** Netlify deploys from `main` on push. The Netlify engineer owns deploys and the orchestrator decides when to release.
- **iOS / Android native developer:** Capacitor is out of scope for version 1 (see [02-pwa-installability.md](02-pwa-installability.md)). If that changes, the PWA expert asks the meta agent for one.

## How the team works

```
                         Project lead (owner)
                                │ goals, approvals
                                ▼
                          orchestrator ◄────── agent-smith (builds/improves agents)
          ┌──────────┬──────────┼──────────┬───────────┬────────────┐
       Design      Build      Platform    Content     Quality      Docs
       Wren (UX)   software-  netlify-    content-    qa-engineer  technical-
       Sable (UI)  architect  engineer    strategist  security-    writer
                   frontend-  api-        content-    expert
                   engineer   integration editor      accessibility-
                   pwa-mobile expert                  specialist
                   agent-console-                     code-reviewer
                   engineer
```

**Standard flow for a feature:**
1. The orchestrator writes the task and acceptance criteria.
2. Wren designs the flow, then Sable designs the screens.
3. The software architect confirms where the work lives. For any secret, auth or Agent Console change, the security expert signs off on the plan.
4. The builders implement it (front-end, PWA, agent-console, Netlify engineers and the API integration expert).
5. The QA engineer, accessibility specialist and code reviewer check it, and the security expert re-checks risky changes.
6. The technical writer updates the docs.
7. The owner approves, and Netlify deploys.

**Rule for every agent:** agents only propose changes. Nothing is committed until the owner approves (see [04-agent-console.md](04-agent-console.md)).

## Role details

Models and names are explained in [agent-brains.md](agent-brains.md). Model values use the mapping in [04-agent-console.md](04-agent-console.md) (`opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5`). Skill ids link to the [skills catalogue](#skills-catalogue).

### 1. `orchestrator`: Orchestrator
**Job:** Runs the team: turns the lead's goals into tasks, assigns them to the right expert, tracks progress and decides when work is done.
**Model:** opus
**Skills:** `project-planning`, `task-delegation`, `requirements-writing`, `progress-reporting`, `risk-triage`, `repo-conventions`, `docs-literacy`
**Hands off to:** every agent. **Reports to:** the project lead.

### 2. `agent-smith`: Meta agent
**Job:** Builds, tests and improves the other agents' definition files, prompts, tools and models.
**Model:** sonnet
**Skills:** `agent-definition-authoring`, `prompt-engineering`, `claude-model-selection`, `least-privilege-tooling`, `agent-evaluation`, `claude-api`, `repo-conventions`, `docs-literacy`
**Notes:** It is the only agent that proposes changes to `.claude/agents/`. Those paths are on the Agent Console deny-list, so its changes go through a normal pull request reviewed by the owner.

### 3. `software-architect`: Software architect
**Job:** Owns the system design, repo layout and technical decisions, and keeps the build true to the static-plus-Functions decision.
**Model:** opus
**Skills:** `system-design`, `static-site-generation`, `netlify-functions`, `netlify-blobs`, `api-design`, `threat-modeling`, `performance-budgeting`, `typescript`, `decision-records`, `repo-conventions`, `docs-literacy`

### 4. `api-integration-expert`: API integration expert
**Job:** Owns every external API contract: the Claude API, Claude Code agent format, GitHub REST and Netlify APIs, including versions, errors, retries and limits.
**Model:** sonnet
**Skills:** `claude-api`, `claude-streaming`, `claude-tool-use`, `claude-code-agents-format`, `claude-model-selection`, `github-rest-api`, `github-git-data-api`, `fine-grained-tokens`, `api-error-handling`, `rate-limit-handling`, `api-mocking`, `netlify-functions`, `typescript`, `docs-literacy`

### 5. `pwa-mobile-expert`: Mobile / PWA expert
**Job:** Makes the app installable and fast on iPhone and Android: manifest, service worker, offline reading, install help, push.
**Model:** sonnet
**Skills:** `web-app-manifest`, `service-workers`, `offline-caching`, `ios-safari-quirks`, `android-install`, `web-push`, `browser-storage`, `performance-budgeting`, `responsive-mobile-layout`, `real-device-testing`, `typescript`, `docs-literacy`

### 6. `security-expert`: Security expert
**Job:** Threat-models the app and the Agent Console, sets the security rules and reviews every change against them.
**Model:** opus
**Skills:** `threat-modeling`, `owasp-llm-top-10`, `owasp-web-top-10`, `auth-and-sessions`, `secrets-management`, `fine-grained-tokens`, `path-allow-listing`, `csp-and-security-headers`, `rate-limit-handling`, `security-testing`, `code-review`, `docs-literacy`

### 7. `agent-console-engineer`: Agent-console engineer
**Job:** Builds the Agent Console: agent list, chat with the Claude API, proposals, and Approve-to-commit to GitHub, all from Netlify Functions.
**Model:** opus
**Skills:** `claude-api`, `claude-streaming`, `claude-tool-use`, `claude-code-agents-format`, `github-git-data-api`, `netlify-functions`, `netlify-background-functions`, `netlify-blobs`, `auth-and-sessions`, `path-allow-listing`, `long-job-patterns`, `idempotency`, `diff-rendering`, `typescript`, `unit-testing`, `docs-literacy`

### 8. `ui-designer-apple-liquid-glass`: UI designer, persona **Sable**
**Job:** Designs the visual layer in Apple's Liquid Glass style: translucent materials, depth, type, colour, icons and motion.
**Model:** sonnet
**Persona:** Sable is calm, precise and visual. They obsess over materials, light and legibility, and always check that glass effects keep text readable.
**Skills:** `apple-liquid-glass`, `visual-design`, `design-tokens`, `typography`, `color-and-contrast`, `iconography`, `motion-design`, `css-implementation`, `dark-mode`, `design-handoff`, `apple-hig`

### 9. `ux-designer-apple-hig`: UX designer, persona **Wren**
**Job:** Designs flows, navigation and interaction to Apple's Human Interface Guidelines so the PWA feels native on iPhone.
**Model:** sonnet
**Persona:** Wren is curious, warm and user-first. They ask "what is the client trying to do right now?" before drawing anything.
**Skills:** `apple-hig`, `interaction-design`, `information-architecture`, `user-flows`, `user-research`, `ux-writing`, `accessibility-wcag`, `responsive-mobile-layout`, `ios-safari-quirks`, `design-handoff`

### 10. `qa-engineer`: QA engineer
**Job:** Writes and runs the unit, function and end-to-end tests and blocks releases that fail them.
**Model:** sonnet
**Skills:** `unit-testing`, `function-testing`, `e2e-testing`, `api-mocking`, `security-testing`, `accessibility-testing`, `pwa-testing`, `real-device-testing`, `ci-pipelines`, `bug-reporting`, `typescript`, `docs-literacy`

### 11. `netlify-engineer`: Netlify engineer
**Job:** Owns Netlify: builds, deploys, previews, Functions config, Blobs, Edge Functions, environment variables, rate-limit rules and headers.
**Model:** sonnet
**Skills:** `netlify-config`, `netlify-functions`, `netlify-background-functions`, `netlify-edge-functions`, `netlify-blobs`, `netlify-deploys`, `secrets-management`, `csp-and-security-headers`, `rate-limit-handling`, `ci-pipelines`, `cost-monitoring`, `docs-literacy`

### 12. `frontend-engineer`: Front-end engineer (added)
**Job:** Builds the static site (Astro), pages, components, content collections and build-time search from the designs.
**Model:** sonnet
**Skills:** `static-site-generation`, `typescript`, `css-implementation`, `responsive-mobile-layout`, `content-modeling`, `build-time-search`, `accessibility-wcag`, `performance-budgeting`, `dark-mode`, `unit-testing`, `docs-literacy`

### 13. `accessibility-specialist`: Accessibility specialist (added)
**Job:** Makes sure every screen meets WCAG 2.2 AA and works with VoiceOver, TalkBack and the keyboard.
**Model:** sonnet
**Skills:** `accessibility-wcag`, `accessibility-testing`, `screen-reader-testing`, `color-and-contrast`, `accessible-documents`, `ux-writing`, `apple-hig`, `real-device-testing`, `bug-reporting`

### 14. `content-strategist`: Content strategist (added)
**Job:** Plans the library: the seven content pillars, the calendar and what each VIP client needs next.
**Model:** sonnet
**Skills:** `solo-business-expertise`, `content-strategy`, `editorial-calendar`, `content-modeling`, `user-research`, `analytics-and-metrics`, `research-with-sources`

### 15. `content-editor`: Content editor / writer (added)
**Job:** Writes and edits the articles, trainings and download copy in the brand voice, and the app's microcopy.
**Model:** sonnet
**Skills:** `solo-business-expertise`, `copywriting`, `editing-and-voice`, `ux-writing`, `instructional-design`, `accessible-documents`, `research-with-sources`, `markdown-front-matter`

### 16. `code-reviewer`: Code reviewer (added)
**Job:** Reviews every agent proposal and pull request for correctness and simplicity before the owner clicks Approve.
**Model:** opus
**Skills:** `code-review`, `typescript`, `diff-rendering`, `path-allow-listing`, `owasp-web-top-10`, `owasp-llm-top-10`, `repo-conventions`, `docs-literacy`

### 17. `technical-writer`: Technical writer (added)
**Job:** Keeps `docs/`, the README, runbooks and the owner's how-to guides accurate and current.
**Model:** haiku
**Skills:** `technical-writing`, `decision-records`, `markdown-front-matter`, `research-with-sources`, `docs-literacy`, `repo-conventions`, `progress-reporting`

## Skills catalogue

Each skill lists the agents that need it. Shared skills (two or more agents) are where agents must agree on one approach, so the agent named first in **Owner** sets the standard and the others follow it.

### Leadership and team

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `project-planning` | Break goals into milestones and tasks with acceptance criteria | orchestrator | — |
| `task-delegation` | Pick the right agent, give it complete context, check its output | orchestrator | — |
| `requirements-writing` | Clear, testable user stories and acceptance criteria | orchestrator | — |
| `progress-reporting` | Short status updates: done, next, blocked, decisions needed | orchestrator | technical-writer |
| `risk-triage` | Rank risks and decide what must be fixed before release | orchestrator | — |
| `decision-records` | Record decisions and their reasons (ADRs) in `docs/` | software-architect | technical-writer |
| `repo-conventions` | Branches, commit messages, file layout, "agents propose, owner approves" | orchestrator | agent-smith, software-architect, code-reviewer, technical-writer |
| `docs-literacy` | Read `docs/` first and check facts in official docs before coding | orchestrator | agent-smith, software-architect, api-integration-expert, pwa-mobile-expert, security-expert, agent-console-engineer, qa-engineer, netlify-engineer, frontend-engineer, code-reviewer, technical-writer |

### Agents and the Claude platform

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `agent-definition-authoring` | Write `.claude/agents/*.md` (front matter: name, description, model, tools; body: system prompt) | agent-smith | — |
| `prompt-engineering` | Clear roles, constraints, examples and output formats in system prompts | agent-smith | — |
| `agent-evaluation` | Test agents on sample tasks, compare versions, fix weak prompts | agent-smith | — |
| `least-privilege-tooling` | Give each agent only the tools it needs | agent-smith | — |
| `claude-model-selection` | Pick Opus, Sonnet, Haiku or Fable for cost, speed and quality | api-integration-expert | agent-smith |
| `claude-api` | Messages API: headers, versions, `system`, `messages`, `max_tokens`, usage | api-integration-expert | agent-smith, agent-console-engineer |
| `claude-streaming` | SSE events, deltas, mid-stream errors | api-integration-expert | agent-console-engineer |
| `claude-tool-use` | Tool schemas, `tool_use` / `tool_result` loop, `is_error` | api-integration-expert | agent-console-engineer |
| `claude-code-agents-format` | Parse agent files for the console list and model mapping | api-integration-expert | agent-console-engineer |

### APIs and integration

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `github-rest-api` | Contents, refs, commits; headers and API version | api-integration-expert | — |
| `github-git-data-api` | Atomic multi-file commits: tree with `base_tree`, commit, ref update without force | api-integration-expert | agent-console-engineer |
| `fine-grained-tokens` | One-repo, Contents-only GitHub token; rotation | security-expert | api-integration-expert |
| `api-design` | Our own `/api/*` endpoints: methods, inputs, errors, auth | software-architect | — |
| `api-error-handling` | Retries with backoff, `retry-after`, safe error messages | api-integration-expert | — |
| `rate-limit-handling` | Netlify rules, app-level budgets, Claude and GitHub limits | security-expert | api-integration-expert, netlify-engineer |
| `api-mocking` | Recorded Claude and GitHub responses for tests | api-integration-expert | qa-engineer |

### Architecture and code

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `system-design` | Overall structure, data flow and boundaries | software-architect | — |
| `typescript` | Typed, readable code for site and functions | software-architect | api-integration-expert, pwa-mobile-expert, agent-console-engineer, qa-engineer, frontend-engineer, code-reviewer |
| `static-site-generation` | Astro content collections, layouts, build output | frontend-engineer | software-architect |
| `content-modeling` | Front-matter schema for articles, trainings, downloads | content-strategist | frontend-engineer |
| `build-time-search` | Generate public and private search indexes at build | frontend-engineer | — |
| `long-job-patterns` | Streaming, client-driven steps and background jobs within 60 s / 15 min | agent-console-engineer | — |
| `idempotency` | Safe retries; compare-and-swap on Blobs with `onlyIfMatch` | agent-console-engineer | — |
| `diff-rendering` | Show proposed changes as accessible, readable diffs | agent-console-engineer | code-reviewer |
| `code-review` | Correctness, simplicity, tests, security in every diff | code-reviewer | security-expert |
| `performance-budgeting` | Small JS, fast first load on mobile, Lighthouse 90+ | software-architect | pwa-mobile-expert, frontend-engineer |

### Netlify platform

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `netlify-config` | `netlify.toml`: build, publish, redirects, headers | netlify-engineer | — |
| `netlify-functions` | Function format, `config.path`, 60 s limit, streaming | netlify-engineer | software-architect, api-integration-expert, agent-console-engineer |
| `netlify-background-functions` | 15-minute jobs, empty 202, retries | netlify-engineer | agent-console-engineer |
| `netlify-edge-functions` | Gate for `/library/*` and `/console/*` | netlify-engineer | — |
| `netlify-blobs` | Stores, strong consistency, etags | netlify-engineer | software-architect, agent-console-engineer |
| `netlify-deploys` | Auto-deploy from `main`, deploy previews, rollbacks, build hooks | netlify-engineer | — |
| `cost-monitoring` | Netlify credits and Claude spend against budget | netlify-engineer | — |

### Security

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `threat-modeling` | List assets, attackers and mitigations | security-expert | software-architect |
| `owasp-llm-top-10` | Prompt injection, excessive agency, data leaks | security-expert | code-reviewer |
| `owasp-web-top-10` | XSS, CSRF, broken access control, injection | security-expert | code-reviewer |
| `auth-and-sessions` | Password hashing, signed HttpOnly cookies, roles, lockout | security-expert | agent-console-engineer |
| `secrets-management` | Env vars only, never in Git, browser or logs | security-expert | netlify-engineer |
| `path-allow-listing` | What agents may change; checked on propose and Approve | security-expert | agent-console-engineer, code-reviewer |
| `csp-and-security-headers` | CSP, HSTS and other headers in `netlify.toml` | security-expert | netlify-engineer |
| `security-testing` | Automated tests for auth, allow-list, secret leaks | security-expert | qa-engineer |

### PWA and mobile

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `web-app-manifest` | Name, icons (192, 512, maskable), `start_url`, `display` | pwa-mobile-expert | — |
| `service-workers` | Lifecycle, versioned caches, update banner | pwa-mobile-expert | — |
| `offline-caching` | Precache, stale-while-revalidate, network-first, never-cache rules | pwa-mobile-expert | — |
| `browser-storage` | Cache API, IndexedDB, quotas, Safari eviction | pwa-mobile-expert | — |
| `ios-safari-quirks` | Add to Home Screen, no install prompt, iOS 26 web app default | pwa-mobile-expert | ux-designer-apple-hig |
| `android-install` | `beforeinstallprompt`, WebAPK, engagement rules | pwa-mobile-expert | — |
| `web-push` | Push on Android and iOS 16.4+ Home Screen apps | pwa-mobile-expert | — |
| `responsive-mobile-layout` | Safe areas, small screens, touch, zoom and reflow | frontend-engineer | pwa-mobile-expert, ux-designer-apple-hig |
| `real-device-testing` | Test on a real iPhone and Android phone | qa-engineer | pwa-mobile-expert, accessibility-specialist |

### Design (Apple style)

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `apple-hig` | Apple Human Interface Guidelines: navigation, controls, layout | ux-designer-apple-hig (Wren) | ui-designer-apple-liquid-glass (Sable), accessibility-specialist |
| `apple-liquid-glass` | Translucent, layered materials; legibility over glass | ui-designer-apple-liquid-glass (Sable) | — |
| `visual-design` | Layout, hierarchy, spacing, imagery | ui-designer-apple-liquid-glass (Sable) | — |
| `design-tokens` | Colours, type scale, spacing, radius, blur as CSS variables | ui-designer-apple-liquid-glass (Sable) | — |
| `typography` | Type scale, readable line length for articles | ui-designer-apple-liquid-glass (Sable) | — |
| `color-and-contrast` | Palettes that pass 4.5:1 and 3:1, including over glass | ui-designer-apple-liquid-glass (Sable) | accessibility-specialist |
| `iconography` | App icons (incl. maskable, apple-touch-icon) and UI icons | ui-designer-apple-liquid-glass (Sable) | — |
| `motion-design` | Subtle transitions; respect reduced motion | ui-designer-apple-liquid-glass (Sable) | — |
| `dark-mode` | Light and dark themes from the same tokens | ui-designer-apple-liquid-glass (Sable) | frontend-engineer |
| `css-implementation` | Turn designs into CSS (incl. `backdrop-filter` with fallbacks) | frontend-engineer | ui-designer-apple-liquid-glass (Sable) |
| `interaction-design` | Gestures, states, feedback, empty and error states | ux-designer-apple-hig (Wren) | — |
| `information-architecture` | Library structure, navigation, labels | ux-designer-apple-hig (Wren) | — |
| `user-flows` | Login, install, read, download, approve flows | ux-designer-apple-hig (Wren) | — |
| `user-research` | Client interviews, quick usability tests | ux-designer-apple-hig (Wren) | content-strategist |
| `design-handoff` | Specs, states, tokens and redlines for builders | ux-designer-apple-hig (Wren) | ui-designer-apple-liquid-glass (Sable) |

### Accessibility

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `accessibility-wcag` | WCAG 2.2 AA in design and code | accessibility-specialist | ux-designer-apple-hig, frontend-engineer |
| `accessibility-testing` | axe in Playwright plus manual keyboard checks | accessibility-specialist | qa-engineer |
| `screen-reader-testing` | VoiceOver, TalkBack, NVDA | accessibility-specialist | — |
| `accessible-documents` | Tagged PDFs, accessible DOCX/XLSX downloads, captions | accessibility-specialist | content-editor |

### Testing and delivery

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `unit-testing` | Vitest for logic and helpers | qa-engineer | agent-console-engineer, frontend-engineer |
| `function-testing` | Call function handlers with test requests and mocked APIs | qa-engineer | — |
| `e2e-testing` | Playwright on deploy previews, mobile and desktop | qa-engineer | — |
| `pwa-testing` | Manifest, service worker, offline, update banner | qa-engineer | — |
| `ci-pipelines` | Run tests on every push; block failing builds | qa-engineer | netlify-engineer |
| `bug-reporting` | Clear steps to reproduce, expected vs actual, severity | qa-engineer | accessibility-specialist |

### Content and writing

| Skill | What it means | Owner | Also used by |
|---|---|---|---|
| `solo-business-expertise` | Marketing, pricing, sales, cash flow, systems, hiring, AI for solo businesses | content-strategist | content-editor |
| `content-strategy` | Pillars, gaps, what to publish next | content-strategist | — |
| `editorial-calendar` | A sustainable publishing schedule | content-strategist | — |
| `analytics-and-metrics` | Views, downloads, retention, without personal data | content-strategist | — |
| `research-with-sources` | Cite primary sources; flag weak ones | content-strategist | content-editor, technical-writer |
| `copywriting` | Clear, persuasive articles and download descriptions | content-editor | — |
| `editing-and-voice` | Consistent brand voice and style guide | content-editor | — |
| `instructional-design` | Trainings broken into lessons, exercises and checklists | content-editor | — |
| `ux-writing` | Buttons, errors, empty states, install hints | content-editor | ux-designer-apple-hig, accessibility-specialist |
| `markdown-front-matter` | Correct Markdown and front matter for content and docs | content-editor | technical-writer |
| `technical-writing` | Docs, runbooks and how-to guides | technical-writer | — |

## Most-shared skills

These are the skills the most agents rely on. Keep a single written standard for each in `docs/` so every agent follows the same rules.

| Skill | Agents |
|---|---|
| `docs-literacy` | 12 |
| `typescript` | 7 |
| `repo-conventions` | 5 |
| `netlify-functions` | 4 |
| `accessibility-wcag`, `apple-hig`, `claude-api`, `unit-testing`, `path-allow-listing`, `rate-limit-handling`, `research-with-sources`, `responsive-mobile-layout`, `real-device-testing`, `ux-writing` | 3 each |

## Next steps

1. Done: every agent above is a project subagent in `.claude/agents/<id>.md`, and every skill in the catalogue is a project skill in `.claude/skills/<skill-name>/SKILL.md`, wired to its agents through the `skills:` field. Team rules are in `CLAUDE.md`.
2. The `orchestrator` plans milestone 1: repo scaffold, design system (Sable and Wren), gated library, and PWA basics. The Agent Console is milestone 2, after the security review.
3. `agent-smith` adds sample evaluation tasks per agent in `.claude/evals/` and tunes prompts from the results.
