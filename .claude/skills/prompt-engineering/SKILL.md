---
name: prompt-engineering
description: "Write clear system prompts with roles, constraints, examples and output formats. Use when writing or improving an agent or skill body."
user-invocable: false
---

# Prompt engineering

- Start with who the agent is and what it owns, in two sentences.
- State hard rules plainly ("Never push to main"). Explain why when the reason helps judgement.
- Give the output format explicitly, with a short example.
- Prefer concrete checklists over adjectives ("contrast ≥ 4.5:1", not "accessible").
- Point to files instead of pasting long reference text; skills are preloaded in full, so keep them short.
- Remove contradictions and duplicates between the agent body, its skills and CLAUDE.md.
- Test with a realistic task (see `agent-evaluation`) before and after a change.

---
Owner: `agent-smith`. Catalogue: `docs/expert-roster.md`.
