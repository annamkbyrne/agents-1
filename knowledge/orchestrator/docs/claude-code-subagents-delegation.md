# Claude Code subagents: how delegation works

Source: https://code.claude.com/docs/en/sub-agents (read November 2026)

## What a subagent starts with
"Each subagent starts with a fresh, isolated context window. It doesn't see your conversation history, the skills you've already invoked, or the files Claude has already read." Its initial context is:
- its own system prompt (the agent file body) plus environment details;
- **the task message**, the delegation prompt you write;
- all CLAUDE.md files the main conversation loads;
- a git status snapshot;
- the full text of skills in its `skills:` field;
- a sibling roster listing other named agents.

→ Your brief is the only task context the expert gets. Make it self-contained.

## Results
The subagent "returns only the summary (or final result/report)" to its caller. Our experts end with a Handoff block so you can route the next step.

## Parallel and background
- "For independent investigations, spawn multiple subagents to work simultaneously." Then synthesise the findings.
- Foreground subagents block until done; background subagents run concurrently, and their permission prompts surface in the main session.
- Custom subagents spawned from the main conversation start in the background by default; `background: true` in front matter keeps one in the background.

## Resuming
"Each subagent invocation creates a new instance." To continue earlier work, resume it with `SendMessage` to the agent's ID or name. "Resumed subagents retain their full conversation history."

## Nesting
"A subagent can spawn subagents of its own, up to three layers below the main conversation." At the limit the `Agent` tool is withheld. `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` changes it. → If you (the orchestrator) are already a subagent, your experts are one layer deeper; they must not spawn more (they have no `Agent` tool anyway).

## Restricting who you can spawn
`tools: …, Agent(agent-a, agent-b)` limits spawnable agents. (The `Task` tool was renamed `Agent` in v2.1.63; `Task(...)` still works as an alias.)

## Best practices (from the docs)
- "Design focused subagents: each subagent should excel at one specific task."
- "Write descriptions that single out one subagent … keep the combined set within the 15,000-token description budget."
- "Limit tool access."
- "Check into version control."
