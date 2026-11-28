---
name: claude-code-agents-format
description: "Parse .claude/agents/*.md front matter for the Agent Console list and model mapping. Use when building the agents index or reading agent files in code."
user-invocable: false
---

# Claude Code agent file format (for parsing)

- Front matter fields used by the console: `name`, `description`, `model`, `skills`, `tools`. The body is the system prompt.
- Parse at build time in `scripts/build-agents-index.mjs` (use a YAML parser such as `yaml` or `gray-matter`). Write `netlify/functions/_generated/agents.json`.
- Map `model` with the allow-list from `claude-model-selection`. Unknown values fall back to `claude-opus-5-5` and log a warning.
- **Inline skills:** for each name in `skills`, append the body of `.claude/skills/<name>/SKILL.md` to the system prompt, so the console behaves like Claude Code's preload.
- `GET /api/agents` returns name, model, description and a short excerpt only; never full prompts.
- Fail the build if two agents share a `name` or a listed skill doesn't exist.

---
Owner: `api-integration-expert`. Also used by: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
