# Claude Code subagent and skill file formats

Sources (read November 2026):
- Subagents: https://code.claude.com/docs/en/sub-agents
- Skills: https://code.claude.com/docs/en/skills

## Subagent files: `.claude/agents/<name>.md`
| Field | Required | Notes (from the docs) |
|---|---|---|
| `name` | yes | Unique, ≤ 256 chars, no `:` (reserved for plugins), don't start with `-`. File name needn't match (we keep them equal). |
| `description` | yes | "When Claude should delegate to this subagent." |
| `tools` | no | Comma string or YAML list. Omit = inherit all. If nothing resolves, the agent fails to launch. Use `skills` (not `Skill`) to preload skills. |
| `disallowedTools` | no | `Bash(git push *)` "still removes the whole tool". |
| `model` | no | `sonnet`, `opus`, `haiku`, `fable`, a full ID like `claude-opus-5-5`, or `inherit`. |
| `permissionMode` | no | `default`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan`, `manual`. |
| `maxTurns` | no | Stops with partial output; can be resumed. |
| `skills` | no | "The full content of each listed skill is injected into the subagent's context at startup, up to the first 32 distinct names." Doesn't limit access: unlisted skills can still be invoked via the Skill tool. |
| `mcpServers`, `hooks`, `memory` (`user`/`project`/`local`), `background`, `effort`, `isolation: worktree`, `omitClaudeMd`, `color`, `initialPrompt`, `autoCompactWindow` | no | See docs. |

`Agent(a, b)` in `tools` restricts which subagents it may spawn. "Write descriptions that single out one subagent … within the 15,000-token description budget."

## Skill files: `.claude/skills/<name>/SKILL.md`
| Field | Notes |
|---|---|
| `name` | Lowercase words with hyphens; defaults to the directory name. |
| `description` | Recommended. "Put the key use case first": `description` + `when_to_use` are truncated at **1,536 characters** in the listing. |
| `when_to_use` | Extra trigger phrases; counts toward the cap. |
| `disable-model-invocation` | `true` = manual `/name` only. **Also prevents preloading into subagents.** Keep `false` for our reference skills. |
| `user-invocable` | `false` hides it from the `/` menu (background knowledge). We use `false`. |
| `allowed-tools`, `disallowed-tools` | Pre-approve or remove tools while the skill is active. |
| `model`, `effort`, `context: fork`, `agent`, `background` | Run the skill in a forked subagent. |
| `paths` | Globs that activate the skill. |
| `argument-hint`, `arguments`, `hooks`, `shell`, `metadata`, `license`, `compatibility` | See docs. |

- Loading: the description is always in context; the body loads when invoked (or at startup when preloaded by a subagent).
- Keep `SKILL.md` **under 500 lines**; move detail into supporting files in the same folder (`reference.md`, `examples.md`, `scripts/`).

## This repo's conventions
- 17 agents, 94 skills; every `skills:` entry must exist (`examples/validate-team.mjs` checks this).
- Each agent has `knowledge/<name>/docs` and `knowledge/<name>/examples`, and its body has a "Before you answer" section pointing there.
