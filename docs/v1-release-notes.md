# v1 release notes

Status: **ready to deploy, once the owner has run the steps in [setup-netlify.md](setup-netlify.md).** Nothing is live until the owner deploys.

Checks at the end of the v1 build, as reported by the team (re-run them before you deploy):

- Type check: clean.
- Unit and function tests (Vitest): 512 passed.
- Build: 19 pages.
- Secret scans of the functions and of `dist/`: clean.
- End-to-end tests (Playwright): 162 passed, plus 6 tests tagged `@preview` that run only on a deploy preview.

## What is in v1

The feature list comes from the design documents ([v1-architecture.md](design/v1-architecture.md), [v1-flows.md](design/v1-flows.md), [04-agent-console.md](04-agent-console.md)) and the build notes. The tests above cover the behaviour; the owner should still try each item in the test run (setup guide, Step 10).

**For clients (VIP retainer)**

- A private library of articles, trainings and downloads. The library is at `/library` and needs a login.
- Each client signs in with their own access code. The owner can revoke one client without affecting the others.
- Trainings made of lessons, as set out in the flows document.
- Downloads are served only to signed-in users. Upload types are PDF, Word (docx), Excel (xlsx), zip, PNG and JPEG, up to 20 MB.
- The app can be installed on a phone home screen, and saved items can be read offline.

**For the owner**

- A login with the owner password, separate from client codes.
- The Agent Console at `/console`. The owner can chat with each agent, see proposals and their diffs, and approve or reject them.
- Approve asks for the owner password again, then commits the change to `main` on GitHub. Netlify then publishes it.
- Long agent jobs run in the background and can be paused and resumed.
- Daily limits on agent messages and tokens, plus a monthly spend limit in the Claude Console.

**Built in for safety**

- Secrets are used only by Netlify Functions. The build fails if a secret is visible to it.
- Agents can only propose changes. Changes to the console, login pages, server code, scripts, the service worker and the team's own files are always refused.
- Login has rate limits and a lockout after five wrong attempts.
- Security headers and a content security policy are set on the site.

## Known limitations

- **Downloads are not available offline.** A download needs a connection. Saved reading is offline, but downloads are not saved to the phone in v1.
- **Signing out clears saved items** on that device.
- **Approved means live.** Approve commits straight to `main`, and Netlify publishes it at once. The owner's diff review is the last check. The safer flow (a branch and pull request, checked on a deploy preview, then merged) is not built yet. See the pending decisions below.
- **Signed-in sessions last a while after logout or revocation.** The page-level gate trusts a short-lived role cookie. For up to 24 hours (clients) or 30 minutes (owner), a cached library page can still be seen after sign-out or revocation. The API and downloads re-check the session, so no data is returned. Source: threat model section 6.
- **Shared access codes can't be fully prevented.** A client can pass their code to someone in their business. Each code can be revoked.
- **The Agent Console Help link and the chat-log Tab stop** are open accessibility items. Their details were not in the sources read for this release, so the accessibility specialist should confirm the fix before clients use the console on a keyboard. The console is owner-only, so the impact is limited to the owner.
- **Real-device screen-reader checks are not done.** VoiceOver on an iPhone and TalkBack on an Android phone still need a manual pass on real devices.
- **Prompt injection cannot be filtered away.** The defence is least privilege, a deny-list and human approval. The owner must read each diff before approving.

## Owner decisions still pending

1. **Approve the decision records.** ADR 0001 is accepted. ADRs [0002](decisions/0002-client-access-codes.md) (client access codes and sessions), [0003](decisions/0003-console-owner-only.md) (owner-only console), [0004](decisions/0004-agent-budget.md) (daily budget) and [0005](decisions/0005-approve-commits-to-main.md) (Approve commits to `main`) are **proposed**. ADRs 0002, 0003 and 0005 also need the security expert's sign-off. Approve or change each one.
2. **Pull request and deploy-preview flow before real clients.** ADR 0005 defers it. Decide whether Approve should open a branch and pull request, so the owner can check a deploy preview before merging. The owner should decide before the first client is invited. A change of direction needs a new ADR that supersedes 0005.
3. **GitHub API version.** The code pins `2026-03-10` (`GH_API_VERSION`). That value was not verified against the GitHub docs during this release. The api-integration-expert should confirm it before go-live.
4. **Monthly spend limit.** Set the Claude Console monthly limit. Decide the figure, and keep `AGENT_DAILY_TOKEN_BUDGET` below the limit divided by 30 (see the setup guide, Step 5).
5. **Console Help link and chat-log Tab stop.** Decide the fix (see Known limitations). The accessibility specialist should advise.
6. **Real-device checks.** Schedule VoiceOver on iPhone and TalkBack on Android, before inviting clients.
7. **Owner checks M-01 to M-05.** Run them and record the date. The list is in the setup guide, Step 8.

## Pre-launch checklist

The owner's checklist is in [setup-netlify.md](setup-netlify.md). In short:

1. Create the GitHub token and the hashes.
2. Set the Netlify site and every environment variable, with the right scopes.
3. Set the Claude Console spend limit.
4. Deploy, then run the `@preview` checks on a deploy preview.
5. Upload the two downloads and update their sizes.
6. Run owner checks M-01 to M-05, and the test as a client and as the owner.
7. Make the pending decisions above, or accept the risk in writing.
