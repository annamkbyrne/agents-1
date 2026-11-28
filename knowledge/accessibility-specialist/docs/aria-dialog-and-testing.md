# Modal dialogs (WAI-ARIA APG) and automated testing

Sources (read November 2026):
- APG Dialog (Modal) Pattern: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
- Playwright accessibility testing: https://playwright.dev/docs/accessibility-testing

## Dialog (modal) pattern
Keyboard:
- **Tab:** next tabbable element inside the dialog; from the last, wraps to the first.
- **Shift+Tab:** previous; from the first, wraps to the last.
- **Escape:** closes the dialog.

Focus:
- "When a dialog opens, focus moves to an element inside the dialog."
- "When a dialog closes, focus returns to the element that invoked the dialog" unless it no longer exists (then a logical next element).

Roles and properties:
- Container has `role="dialog"` and `aria-modal="true"`.
- Label via `aria-labelledby` pointing at a visible title, or `aria-label`.
- Optional `aria-describedby` for the main message.

The native `<dialog>` element with `showModal()` gives the modal behaviour, focus containment and Escape-to-close in current browsers. Still verify focus return and labelling.

Applies to: the Agent Console **Approve** confirmation, the iPhone install guide sheet, and any "Are you sure?" prompt.

## Automated checks (axe via Playwright)
```js
import AxeBuilder from '@axe-core/playwright';
const results = await new AxeBuilder({ page })
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
  .analyze();
expect(results.violations).toEqual([]);
```
"Automated accessibility tests can detect some common accessibility problems such as missing or invalid properties. But many accessibility problems can only be discovered through manual testing." Combine with keyboard, zoom and screen-reader checks.
