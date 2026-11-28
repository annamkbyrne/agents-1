# Example: routing a Handoff

The `agent-console-engineer` returns:

```
## Handoff
Done: netlify/functions/proposals-approve.mts, tests in tests/functions/approve.test.ts
Verified: npm test, 14 passed
Needs from security-expert: confirm Approve should also require Sec-Fetch-Site: same-origin
Needs from accessibility-specialist: check the confirm dialog in src/components/ApproveDialog.astro
Risks / open questions: if main moves during approval we mark the proposal "stale"; owner must re-review
```

What the orchestrator does next (one message, two parallel calls):
1. To `security-expert`: "Review `netlify/functions/proposals-approve.mts`. Question from the console engineer: should Approve also require `Sec-Fetch-Site: same-origin`? Our CSRF notes are in `knowledge/security-expert/docs/owasp-sessions-csrf-passwords.md`. Reply with a decision and any test to add."
2. To `accessibility-specialist`: "Check `src/components/ApproveDialog.astro` against the APG modal pattern (`knowledge/accessibility-specialist/docs/aria-dialog-and-testing.md`)."

Then, when both reply: if the security expert adds a rule, send it back to the console engineer; queue `code-reviewer`; add the "stale" behaviour to the owner's open questions in the progress report.

The experts never message each other; every "Needs from" line becomes a brief from the orchestrator.
