# Playwright reference notes

Sources (read November 2026):
- Best practices: https://playwright.dev/docs/best-practices
- Emulation: https://playwright.dev/docs/emulation
- Service workers: https://playwright.dev/docs/service-workers
- Accessibility testing: https://playwright.dev/docs/accessibility-testing
- Mock APIs: https://playwright.dev/docs/mock

## Best practices
- "Automated tests should verify that the application code works for the end users, and avoid relying on implementation details."
- "Each test should be completely isolated from another test and should run independently with its own local storage, session storage, data, cookies etc."
- "Only test what you control … use the Playwright Network API and guarantee the response needed." → mock Claude and GitHub; never call them.
  ```js
  await page.route('**/api/fetch_data_third_party_dependency', route => route.fulfill({ status: 200, body: testData }));
  ```
- Locators: prefer user-facing ones. `page.getByRole('button', { name: 'submit' })`. "Locators come with auto waiting and retry-ability."
- Web-first assertions: `await expect(page.getByText('welcome')).toBeVisible();`, not `expect(await …isVisible()).toBe(true)`.
- "For CI failures, use the Playwright trace viewer instead of videos and screenshots."
- "Use Linux when running your tests on CI as it is cheaper."
- Lint with `@typescript-eslint/no-floating-promises` "to make sure there are no missing awaits".

## Emulation
```ts
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'Mobile Safari', use: { ...devices['iPhone 13'] } },
  ],
});
```
- Set `viewport` *after* spreading `devices[...]`, since devices define their own.
- Media: `colorScheme: 'dark'`, `reducedMotion: 'reduce'`, `forcedColors: 'active'`, `contrast: 'more'`, or `await page.emulateMedia({ colorScheme: 'dark' })`.
- Offline: `use: { offline: true }` in config, or `await context.setOffline(true)` mid-test.
- `locale`, `timezoneId`, `permissions: ['notifications']`, `context.grantPermissions([...], { origin })`.

## Service workers
- "Service workers are only supported on Chromium-based browsers." Run PWA tests in the Chromium project.
- Wait for registration:
  ```js
  const serviceWorkerPromise = context.waitForEvent('serviceworker');
  await page.goto('/example-with-a-service-worker.html');
  const serviceworker = await serviceWorkerPromise;
  ```
- `context.serviceWorkers()` lists them. `use: { serviceWorkers: 'block' }` disables them (useful when a test mocks network routes and the worker would otherwise answer from cache).
- Requests made by a service worker can be routed: `route.request().serviceWorker()` is non-null for them.

## Accessibility testing (axe)
```js
import AxeBuilder from '@axe-core/playwright';
const results = await new AxeBuilder({ page })
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])   // add 'wcag22aa' for 2.2
  .exclude('#element-with-known-issue')
  .analyze();
expect(results.violations).toEqual([]);
```
- `.include(selector)`, `.exclude(selector)`, `.disableRules(['duplicate-id'])`.
- "Many accessibility problems can only be discovered through manual testing. We recommend using a combination of automated testing, manual accessibility assessments, and inclusive user testing."

## Project rules
- Run with `--trace off` by default; `--trace on` to debug a failure.
- PWA install/Home Screen behaviour on iOS can't be emulated: use a real device.
