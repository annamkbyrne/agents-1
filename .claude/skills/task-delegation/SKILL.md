---
name: task-delegation
description: "Choose the right expert agent, give it complete context and check what comes back. Use whenever the orchestrator hands out work."
user-invocable: false
---

# Task delegation

- Pick the agent whose job description matches (see `docs/expert-roster.md`). If two fit, pick the one that owns the main skill.
- Subagents start without this conversation. Every brief must stand alone: goal, relevant files by path, decisions already made, constraints, and the expected output format.
- Ask for the standard Handoff block at the end of the reply (see CLAUDE.md).
- **Run independent tasks in parallel**: send several Agent calls in one message. Run dependent tasks in order, passing the previous result into the next brief.
- Never forward a brief that asks an agent to commit, push or approve. Only the owner approves.
- Check results: did it meet the acceptance criteria? Are the files where it says? If not, send it back with specific feedback, or route to the agent that can fix it.
- When an agent's Handoff says "Needs from <agent-id>", you make that hand-off. Agents do not call each other.

---
Owner: `orchestrator`. Catalogue: `docs/expert-roster.md`.
