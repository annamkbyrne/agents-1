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
2. **Client login.** Each VIP client gets their own login (recommended: Netlify Identity, which Netlify says is supported again since February 2026), or everyone shares one access code. See file 3.
3. **Who can use the Agent Console?** These docs assume only the owner.
4. **Budget.** A monthly cap for Claude API spend, so the app's own limit can be set below it.

## How these docs were made

Each fact was checked against the official docs named next to it (MDN, web.dev, WebKit, Netlify, Claude, GitHub, W3C, US Census Bureau, Gusto). Where only secondary sources were found, the text says so. Docs change, so agents should re-check a number before relying on it in code.
