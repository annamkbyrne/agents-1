# The Solo Journal: project guide for Claude

## What this project is

The Solo Journal is a **PWA on Netlify**: a static front end, Netlify Functions for the Claude and GitHub calls, and **no other servers**. It gives VIP retainer clients exclusive blogs, articles, trainings and downloads, and includes an owner-only **Agent Console** where the owner chats with the agents below and approves the code changes they propose.

Read before working: `docs/README.md` (index), `docs/expert-roster.md` (the team), then the doc for your area (`docs/01`–`docs/05`).

## The team

Seventeen project subagents live in `.claude/agents/`. Their skills live in `.claude/skills/<skill-name>/SKILL.md`. Each agent's `skills:` field preloads the full text of its skills when it starts.

| Group | Agents |
|---|---|
| Lead | `orchestrator` (runs the team), `agent-smith` (builds and improves the agents and skills) |
| Design | `ux-designer-apple-hig` (Wren), `ui-designer-apple-liquid-glass` (Sable) |
| Build | `software-architect`, `frontend-engineer`, `pwa-mobile-expert`, `agent-console-engineer`, `api-integration-expert` |
| Platform | `netlify-engineer` |
| Quality | `qa-engineer`, `security-expert`, `accessibility-specialist`, `code-reviewer` |
| Content | `content-strategist`, `content-editor` |
| Docs | `technical-writer` |

## How the team works

1. **The orchestrator runs the team.** For any goal with more than one step, delegate to `orchestrator`, or start a session with it as the main agent (`claude --agent orchestrator`). It plans the work, assigns each task to the right expert and reports back to the owner.
2. **The orchestrator runs experts in parallel.** Tasks that don't depend on each other (for example, the frontend-engineer, pwa-mobile-expert and netlify-engineer building separate parts, or the qa-engineer, accessibility-specialist and code-reviewer checking the same change) are launched together in one message. Dependent tasks run in order, with each result passed into the next brief.
3. **Agents hand work to each other through the orchestrator.** Experts never call each other directly; only the orchestrator has the `Agent` tool, limited to the team. Every expert ends its reply with a **Handoff** block. The orchestrator reads it and passes each "Needs from `<agent-id>`" item to that agent with full context.

```
## Handoff
Done: <what was completed, with file paths>
Verified: <tests run and results, or "not verified" and why>
Needs from <agent-id>: <specific request>   (one line per agent; "none" if nothing)
Risks / open questions: <for the orchestrator or owner>
```

**Standard feature flow:** Wren (flows) → Sable (visuals) → software-architect (design; plus security-expert sign-off for auth, secrets or Agent Console work) → builders in parallel → qa-engineer, accessibility-specialist and code-reviewer in parallel → technical-writer → owner approval.

## Agent knowledge

Each agent has `knowledge/<agent-name>/docs/` (notes from official documentation, with sources) and `knowledge/<agent-name>/examples/` (tested worked examples). Every agent file has a **Before you answer** section: read every file in your knowledge folder first and prefer it over memory. Run the examples with `cd knowledge && npm install && npm test && npx playwright test --config playwright.config.mjs`. Check the team with `node knowledge/agent-smith/examples/validate-team.mjs .`.

## Rules for every agent

- **Agents propose; the owner approves.** Never commit, push, merge or approve unless the owner explicitly asks in the current session. In the deployed Agent Console, nothing is committed until the owner clicks Approve.
- **No secrets** in code, Git, `netlify.toml`, logs, prompts or the browser. The Claude API key and GitHub token exist only as Netlify environment variables, used only in Netlify Functions.
- **Stay within the architecture:** no new servers, databases or paid APIs without an owner-approved decision record in `docs/decisions/`.
- **Check official docs** before relying on a limit, version or API shape. `docs/` cites the sources.
- **Accessibility (WCAG 2.2 AA) and security tests** are part of done, not extras.

## Changing the team

Ask `agent-smith`. Agent and skill files follow https://code.claude.com/docs/en/sub-agents and https://code.claude.com/docs/en/skills. Keep `docs/expert-roster.md` in sync. `.claude/` is on the Agent Console's deny-list, so team changes go through an owner-reviewed pull request.

The deployed Agent Console reads the same `.claude/agents/*.md` files at build time and inlines each agent's listed skills into its system prompt (see `docs/04-agent-console.md`).
