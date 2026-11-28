---
name: e2e-testing
description: "Run Playwright end-to-end tests on deploy previews, mobile and desktop. Use when testing full flows."
user-invocable: false
---

# End-to-end testing (Playwright)

- Projects: `Mobile Safari` (iPhone emulation), `Mobile Chrome` (Pixel emulation), `Desktop Chrome`.
- Base URL from `DEPLOY_URL` (deploy preview); seed test accounts via env vars on the preview only.
- Cover the flows in `user-flows`: login, library, article, download, save offline, console chat (with Claude mocked on previews), approve (GitHub mocked).
- Run with `--trace off` by default; turn traces on to debug a failure.
- Emulation does not reproduce iOS Home Screen behaviour; that's covered by `real-device-testing`.

---
Owner: `qa-engineer`. Catalogue: `docs/expert-roster.md`.
