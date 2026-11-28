---
name: agent-definition-authoring
description: "Write and edit Claude Code subagent files in .claude/agents/. Use when creating, renaming or changing an agent."
user-invocable: false
---

# Agent definition authoring

Official reference: https://code.claude.com/docs/en/sub-agents

File: `.claude/agents/<id>.md`, YAML front matter then the system prompt.
```yaml
---
name: <id>                 # required, unique, no ":"
description: <when to delegate to this agent>   # required; lead with the trigger
tools: Read, Grep, Glob    # omit = inherit all; keep minimal
model: sonnet              # sonnet | opus | haiku | fable | full id | inherit
skills:                    # full skill text preloaded at startup (first 32 names)
  - docs-literacy
color: blue                # optional
---
<system prompt>
```
Other supported fields: `disallowedTools`, `permissionMode`, `maxTurns`, `mcpServers`, `hooks`, `memory`, `background`, `effort`, `isolation: worktree`, `omitClaudeMd`.

Rules for this repo:
- Keep `name`, the file name and the roster id identical.
- The body must include: role, responsibilities, boundaries, how to work, and the Handoff block from CLAUDE.md.
- Only the orchestrator gets the `Agent` tool, restricted as `Agent(id1, id2, ...)`.
- Update `docs/expert-roster.md` in the same change when roles or skills change.
- The Agent Console reads these files. Keep the description readable as a "personality" line.

---
Owner: `agent-smith`. Catalogue: `docs/expert-roster.md`.
