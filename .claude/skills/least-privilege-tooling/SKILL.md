---
name: least-privilege-tooling
description: "Give each agent only the tools it needs. Use when setting tools, disallowedTools or permissionMode on an agent."
user-invocable: false
---

# Least-privilege tooling

- Read-only reviewers (architect, code-reviewer): `Read, Grep, Glob` plus `Bash` only if they must run tests or `git diff`.
- Builders: `Read, Write, Edit, Grep, Glob, Bash`.
- Designers and writers: `Read, Write, Edit, Grep, Glob` plus `WebFetch, WebSearch` for research.
- Only the orchestrator gets `Agent(...)`, listing the team ids explicitly.
- Never grant `bypassPermissions`. Don't add MCP servers an agent doesn't need.
- A `disallowedTools` entry with a specifier like `Bash(git push *)` removes the whole tool, so express push rules in the prompt and in permission settings instead.

---
Owner: `agent-smith`. Catalogue: `docs/expert-roster.md`.
