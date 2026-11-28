---
name: repo-conventions
description: "Follow this repo's branch, commit, layout and approval rules. Use before creating files, committing or proposing changes."
user-invocable: false
---

# Repo conventions

- Layout: see `docs/03-architecture.md` ("Suggested repo layout"). Agents in `.claude/agents/`, skills in `.claude/skills/<name>/SKILL.md`, docs in `docs/`.
- **Agents propose, the owner approves.** Never push to `main`, merge, or approve on your own. Commit or push only when the owner asks in this session.
- Commit messages: imperative summary under 72 characters, then a body with the why. Agent Console commits use `agent(<agent-id>): <title>`.
- Branches: `main` deploys to production on Netlify. Feature work goes on a branch and a pull request, which gets a deploy preview.
- Never commit secrets, `.env` files, tokens or build output (`dist/`).
- Keep files small and focused; match existing style.

---
Owner: `orchestrator`. Also used by: `agent-smith`, `software-architect`, `code-reviewer`, `technical-writer`. Catalogue: `docs/expert-roster.md`.
