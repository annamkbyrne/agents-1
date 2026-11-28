# 5. Testing and accessibility

## Testing layers

| Layer | Tool (free, open source) | What to test |
|---|---|---|
| Unit | [Vitest](https://vitest.dev) | Path allow-list, session signing/verification, model mapping, agent front-matter parsing, rate-limit counters, content front-matter schema |
| Functions | Vitest calling the handler directly with a `Request`, plus `netlify dev` for manual checks | Auth on every endpoint, input validation, error responses that leak nothing, idempotent background job, approve compare-and-swap |
| End-to-end | [Playwright](https://playwright.dev) | Login flows, gated pages, downloads, offline mode, install hints, Agent Console happy path |
| Accessibility | [axe-core](https://github.com/dequelabs/axe-core) via `@axe-core/playwright`, plus manual checks | WCAG 2.2 AA (below) |
| Performance | Lighthouse (CLI or DevTools) | Performance, accessibility, best practices, SEO |
| Real devices | An iPhone and an Android phone | Install, offline, icons, push (if used) |

Run unit and function tests on every push (GitHub Actions or Netlify build command `npm test && npm run build`), and end-to-end tests against the Netlify deploy preview.

## Must-have tests for security (Agent Console)

Each of these should be an automated test that fails the build:

- Every `/api/agents/*` and `/api/proposals/*` endpoint returns **401** without a session and **403** with a *client* session.
- A wrong `Origin` header on any `POST` returns 403.
- The allow-list rejects: `../netlify.toml`, `/etc/passwd`, `.github/workflows/x.yml`, `netlify/functions/a.mts`, `.claude/agents/x.md`, `package.json`, `src/content/articles/a\\b.md`, a path with NUL, and content containing `sk-ant-` or `github_pat_`.
- The allow-list accepts `src/content/articles/raise-your-prices.md`.
- Approving the same proposal twice in parallel produces **one** commit (compare-and-swap).
- If `main` moved since the proposal, approve refuses and asks to re-review.
- The tree is created **with** `base_tree` (assert on the mocked GitHub request body).
- No response body, header or log line contains the values of `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` or `SESSION_SECRET` (set fake values in tests and grep the output).
- The built `dist/` folder contains none of those values (scan after `npm run build`).
- Daily token budget: after the budget is used up, chat returns 429 with a friendly message.

**Mock external APIs in tests.** Never call the real Claude or GitHub APIs from CI. Use recorded responses: a streamed Claude reply with `text_delta` events, a `tool_use` reply calling `propose_change`, a mid-stream `error` event, a 429 with `retry-after`, a 529; and GitHub responses for ref, commit, tree, commit-create and ref-update (including a 422 for a non-fast-forward).

## PWA checks

Lighthouse **removed its PWA category in version 12** (May 2024); installability checks now live in Chrome DevTools ([Chrome blog](https://developer.chrome.com/blog/update-install-criteria); [Lighthouse releases](https://github.com/GoogleChrome/lighthouse/releases)). So:

- **Automated (Playwright):**
  - `/manifest.webmanifest` returns 200 and valid JSON with `name`, `start_url`, `display: "standalone"`, and 192 px and 512 px icons that load.
  - The service worker registers (`navigator.serviceWorker.ready`).
  - Offline: load a page, `context.setOffline(true)`, reload, and confirm the page or the offline page shows.
  - After a new deploy, the "new version available" banner appears.
  - On logout, caches holding private pages are cleared.
- **Manual:** Chrome DevTools → Application → Manifest shows no installability errors; install on Android (Chrome) and iPhone (Safari Share → Add to Home Screen); check name, icon, splash colours, standalone display and that the app opens on `start_url`.
- Playwright device emulation (for example `devices['iPhone 15']`, `devices['Pixel 7']`) is useful for layout checks but **does not reproduce iOS Home Screen behaviour**. Test that on a real iPhone.

## Accessibility: WCAG 2.2 level AA

WCAG 2.2 became a W3C Recommendation on 5 October 2023 and adds 9 success criteria to 2.1 ([W3C: What's new in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)). The ones that matter most for this app:

| Criterion | Level | What it means for The Solo Journal |
|---|---|---|
| 2.5.8 Target Size (Minimum) | AA | Buttons and links at least **24 × 24 CSS px** (aim for 44 × 44 on mobile): Install, Download, Approve, filter chips |
| 2.4.11 Focus Not Obscured (Minimum) | AA | A sticky header or install banner must not fully cover the focused element |
| 3.3.8 Accessible Authentication (Minimum) | AA | Login can't rely on memory tests or puzzles; allow paste and password managers (`autocomplete="current-password"`) |
| 3.2.6 Consistent Help | A | Contact/help link in the same place on every page |
| 3.3.7 Redundant Entry | A | Don't make clients re-type information already given |
| 2.5.7 Dragging Movements | AA | Any drag (e.g. reordering) needs a click/tap alternative |

Core checks from earlier WCAG versions:

- **Colour contrast:** 4.5:1 for body text, 3:1 for large text and UI parts. Test light and dark modes.
- **Keyboard:** everything works with Tab, Enter, Space and Escape; visible focus ring; skip-to-content link.
- **Semantics:** one `<h1>` per page, ordered headings, `<nav>`, `<main>`, real `<button>`s, labelled form fields, `lang="en"`.
- **Images:** meaningful `alt`; decorative images `alt=""`.
- **Video trainings:** captions; transcripts for audio.
- **Downloads:** say the file type and size in the link ("Pricing calculator (Excel, 48 KB)"). Make PDFs accessible (tagged, with headings), or offer a web or DOCX version.
- **Zoom and reflow:** usable at 320 px wide and 200% text size, no horizontal scrolling. Don't disable zoom in the viewport meta tag.
- **Motion:** respect `prefers-reduced-motion`.
- **Agent Console chat:** put new messages in an `aria-live="polite"` region; announce "Agent is typing" and errors; the Approve dialog traps focus and returns it on close; diffs are readable as text, not colour alone (use + and − markers).
- **Install hint and offline banner:** dismissible, announced to screen readers, not covering content.

### Testing accessibility

1. **Automated:** run axe on every main page in Playwright (home, library, an article, a training, downloads, login, console, proposal view). Fail the build on any "serious" or "critical" violation. Automated tools catch only part of the issues, so also do the manual checks.
2. **Keyboard pass** on each page.
3. **Screen readers:** VoiceOver on iPhone (the main client device) and TalkBack on Android; NVDA or VoiceOver on desktop for the console.
4. **Zoom** to 200% and a 320 px wide viewport.

## Definition of done for a feature

- Unit and function tests pass, including the security tests above.
- Playwright e2e passes on the deploy preview at mobile and desktop sizes.
- No serious or critical axe violations; manual keyboard check done.
- Lighthouse performance and accessibility scores of 90+ on mobile.
- No secrets in `dist/` or responses.

## Sources

- W3C: [What's new in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/); [WebAIM WCAG 2.2 checklist](https://webaim.org/standards/wcag/wcag22)
- Chrome: [Revisiting Chrome's installability criteria](https://developer.chrome.com/blog/update-install-criteria); [Lighthouse releases](https://github.com/GoogleChrome/lighthouse/releases)
- [Playwright](https://playwright.dev), [Vitest](https://vitest.dev), [axe-core](https://github.com/dequelabs/axe-core)
- See files 2–4 for the PWA, Netlify, Claude and GitHub sources these tests check against.
