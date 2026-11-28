---
name: release-notes
description: "Write the owner-facing release note after a deploy: what changed for clients, in plain words. Use after a production deploy or when the owner asks what's new."
user-invocable: false
---

# Release notes

Audience: the owner, who forwards it to VIP clients. Plain language, no jargon.

Format (≤ 120 words):
```
## What's new in The Solo Journal (<Month D, YYYY>)
- <client-visible change, starting with a verb>
- <…>
Fixed: <one line, only if clients noticed the problem>
```

Rules:
- Only client-visible changes. Skip refactors, tests and dependency bumps.
- Link each new resource by its title.
- Never mention internal tools, agents or file paths.

---
Owner: `technical-writer`. Example of a well-formed skill for agent-smith; not wired to any agent.
