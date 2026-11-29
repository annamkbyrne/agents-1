# The Solo Journal — research docs

The Solo Journal is an installable web app (PWA) on Netlify. It gives VIP retainer clients private access to blogs, articles, trainings and downloads that are not published anywhere else. It also has an **Agent Console**: an owner-only page where you can chat with the agents defined in `.claude/agents/` and approve the code changes they propose before anything is committed to GitHub.

These docs are the shared context for the expert agents who will build the app. Read this index first, then [expert-roster.md](expert-roster.md) to find your role, then the file for your area.

| # | File | What it covers | Main reader |
|---|------|----------------|-------------|
| 1 | [01-use-case-and-content-strategy.md](01-use-case-and-content-strategy.md) | Who the app is for, the content pillars that help a solo business grow ("10x"), and the evidence behind them | Content strategist, product |
| 2 | [02-pwa-installability.md](02-pwa-installability.md) | What makes the app installable on iPhone and Android, offline caching, and when a native wrapper (Capacitor) is worth it | Front-end, PWA |
| 3 | [03-architecture.md](03-architecture.md) | Static Netlify site, Netlify Functions, Blobs, gating private content, environment variables, repo layout | Architect, back-end |
| 4 | [04-agent-console.md](04-agent-console.md) | Agent list, chat via the Claude API, propose-then-approve commits to GitHub, security model, long jobs within Netlify's time limits | Back-end, security |
| 5 | [05-testing-and-accessibility.md](05-testing-and-accessibility.md) | Unit, function and end-to-end tests, PWA checks, WCAG 2.2 AA | QA, accessibility |
| — | [agent-brains.md](agent-brains.md) | Each agent's model, first name and personality | Owner, agent-smith |
| — | [expert-roster.md](expert-roster.md) | The 17 agents on the team, their jobs, and which skills they share | Orchestrator, meta agent |
| — | [setup-netlify.md](setup-netlify.md) | **Owner guide:** create the token and hashes, set Netlify up, deploy, upload downloads, run the checks | Owner |
| — | [v1-release-notes.md](v1-release-notes.md) | What is in v1, known limitations, and the owner decisions still pending | Owner, orchestrator |
| — | [decisions/](decisions/) | Architecture decision records (ADRs), numbered in order. 0001 is accepted; 0002 to 0005 are proposed. | Owner, software-architect |
| — | [design/](design/) | The v1 build contract: [v1-architecture.md](design/v1-architecture.md) (endpoints, stores, shared modules, environment variables) and [v1-flows.md](design/v1-flows.md) (screens and copy), plus [v1-visual-spec.md](design/v1-visual-spec.md) | Builders, designers |
| — | [security/](security/) | [threat-model.md](security/threat-model.md): assets, threats, rules R1 to R14, required tests, owner checks M-01 to M-05, and the security ruling on the v1 build | Security expert, owner |

## Decisions already made

- **Hosting:** Netlify, static site plus Netlify Functions. No separate server.
- **No paid third-party API is needed for the content side.** Content is Markdown in the repo, built into static pages. The only paid API is the Claude API, and only for the Agent Console.
- **The Claude API key and the GitHub token live only in Netlify environment variables** and are used only inside Netlify Functions. Nothing secret reaches the browser.
- **Agents never commit on their own.** They create a *proposal*; a human clicks **Approve**; only then does a function commit to GitHub, and Netlify redeploys from that commit.
- **The GitHub token is a fine-grained personal access token limited to this one repository** (`annamkbyrne/agents-1`) with *Contents: read and write* only.

## Key numbers (verified in the official docs, November 2026)

| Limit | Value | Source |
|---|---|---|
| Netlify synchronous function time limit | 60 s, not configurable | [Netlify: Configuration for functions](https://docs.netlify.com/build/functions/configuration/) |
| Netlify streaming function limit | 60 s, 20 MB response | [Netlify: Functions API](https://docs.netlify.com/build/functions/api/) |
| Netlify background function limit | 15 min, client gets an empty `202` | [Netlify: Background Functions](https://docs.netlify.com/build/functions/background-functions/) |
| Netlify code-based rate-limit rules | 2 per project on Free/Personal, 5 on Pro | [Netlify: Rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/) |
| Netlify Blobs eventual-consistency delay | up to 60 s (strong consistency available) | [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) |
| Chrome install criteria | HTTPS, manifest with name, 192 px + 512 px icons, `start_url`, `display` | [web.dev: install criteria](https://web.dev/articles/install-criteria) |
| GitHub REST limit for a token | 5,000 requests/hour; 80 content-creating requests/min | [GitHub: REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) |
| Recommended Claude model | `claude-opus-5-5` for most workloads; `claude-haiku-5-5` for cheap, fast tasks | [Claude: Models overview](https://platform.claude.com/docs/en/models/overview) |

## Open questions for the owner

1. **"10x from the API fields."** We read this as "the business fields (marketing, sales, operations, finance, AI) the content should cover". If you meant something else, such as fields in a specific API, say so and we will update file 1.
2. **Client login.** Answered in the v1 build by [ADR 0002](decisions/0002-client-access-codes.md) (proposed): each client gets their own access code, with no external login service. Netlify Identity was not chosen.
3. **Who can use the Agent Console?** Answered by [ADR 0003](decisions/0003-console-owner-only.md) (proposed): the owner only.
4. **Budget.** Answered by [ADR 0004](decisions/0004-agent-budget.md) (proposed): 200,000 tokens and 200 messages a day in the app, plus a monthly spend limit in the Claude Console. The owner still sets the monthly figure.

## How these docs were made

Each fact was checked against the official docs named next to it (MDN, web.dev, WebKit, Netlify, Claude, GitHub, W3C, US Census Bureau, Gusto). Where only secondary sources were found, the text says so. Docs change, so agents should re-check a number before relying on it in code.
