# Code review standards

Sources (read November 2026):
- Google Engineering Practices, The Standard of Code Review: https://google.github.io/eng-practices/review/reviewer/standard.html
- Google Engineering Practices, What to look for in a code review: https://google.github.io/eng-practices/review/reviewer/looking-for.html
- OWASP LLM06 Excessive Agency: https://genai.owasp.org/llmrisk/llm062025-excessive-agency/
- GitHub Git trees (base_tree warning): https://docs.github.com/en/rest/git/trees

## The standard
- "Reviewers should favor approving a CL once it is in a state where it definitely improves the overall code health of the system being worked on, even if the CL isn't perfect."
- "There is no such thing as 'perfect' code; there is only better code."
- Minor points: "prefix it with something like 'Nit: '" so the author knows it's optional polish.
- Conflicts: seek consensus first, then talk, then escalate. "Don't let a CL sit around because the author and the reviewer can't come to an agreement." → Here, escalate to the orchestrator and the owner.

## What to look for (Google's list)
| Area | Question |
|---|---|
| Design | "The most important thing to cover in a review is the overall design." |
| Functionality | "Does this CL do what the developer intended?" |
| Complexity | "Is the CL more complex than it should be?" |
| Tests | Unit, integration or end-to-end as appropriate. |
| Naming | Good names for everything? |
| Comments | Clear, and explain why. |
| Style / consistency | Follow the style guide. |
| Documentation | If it changes how people build, test or use the code, docs are updated too. |
| Every line | "Look at every line of code that you have been assigned to review." |
| Context | Look at the change in a broad context. |
| Good things | "If you see something nice in the CL, tell the developer." |

## Project-specific blockers (always check)
- An endpoint without an owner/client session check, Origin check or input schema.
- Any path to GitHub that skips the allow-list re-check at Approve time (OWASP "complete mediation").
- A Git tree created **without `base_tree`**, or a ref update with `force: true`.
- A secret in code, logs, responses or `netlify.toml`.
- Agent output rendered as raw HTML.
- A function relying on `netlify.toml` headers (they don't apply to function responses).
- Missing tests for new security logic.
