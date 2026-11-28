# Flow: owner approves an agent's proposal

Entry: Console → an agent chat shows a proposal card "Add raise-your-prices article · 1 file".

1. **Proposal card** (in chat). Title, agent, file count, risk badge if any file is outside `src/content/`. Primary action: **Review changes**.
2. **Review screen.** Large title = proposal title. Summary paragraph. One collapsible section per file with +/− diff as text. **Approve and publish** stays disabled until every file has been opened once; helper text says why.
3. **Confirm dialog** (APG modal). Title "Publish this change?" Message: "This commits 1 file to the main branch. Netlify will deploy it to clients in about a minute." Buttons: **Cancel** (initial focus) and **Publish**.
4. **Publishing.** Inline status (live region): "Publishing…". The button shows a spinner and is disabled.
5. **Done.** "Published. Commit a1b2c3d. Live in about a minute." Link: **View on GitHub**. Return to the chat.

Unhappy paths:
| Case | What the owner sees | Next step |
|---|---|---|
| `main` moved (stale) | "The site changed since this proposal was made. Ask the agent to update it." | Button: **Ask agent to refresh** |
| Allow-list rejection | "This change touches a protected file (netlify/…), so it can't be approved here." | Link to the pull-request route |
| Session expired | Login sheet; returns to the same review screen | n/a |
| GitHub error / rate limit | "GitHub didn't respond. Nothing was published. Try again in a minute." | **Try again** |
| Double tap | Second tap does nothing (button disabled; server CAS also protects) | n/a |

HIG notes: navigation stays in the tab bar (Console tab); no actions in the tab bar; Cancel is never the destructive style; Reduce Motion replaces the sheet slide with a fade.
