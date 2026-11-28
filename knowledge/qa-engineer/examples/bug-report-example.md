# Example bug report (found by pwa-offline.spec.mjs while writing these examples)

**Title:** Page reloads by itself on first visit when the service worker installs
**Severity:** high (readers lose their place; breaks offline setup)
**Environment:** Chromium 1.63 (Playwright), demo site at `/pwa-mobile-expert/examples/demo-site/`, commit before fix
**Steps:** 1. Open the home page in a fresh profile. 2. Wait for the service worker to install. 3. Interact with the page.
**Expected:** the page stays put; a "new version" banner appears only for later updates.
**Actual:** the page reloads on its own; Playwright reports `page.reload: net::ERR_ABORTED; maybe frame was detached?` and `Execution context was destroyed`.
**Cause:** `install-hint.js` reloaded on every `controllerchange`, which also fires when `clients.claim()` runs on first install.
**Fix:** only reload after the user taps **Refresh** (`userAskedToRefresh` flag). Fixed in `install-hint.js`; all 17 browser checks pass.
**Owner:** `pwa-mobile-expert`
