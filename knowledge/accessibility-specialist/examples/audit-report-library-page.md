# Example audit: Library page (mobile, iPhone + VoiceOver, Chrome + axe)

| # | Issue | WCAG | Severity | Where | Fix |
|---|---|---|---|---|---|
| 1 | Last card hidden behind the glass tab bar when tabbing | 2.4.11 Focus Not Obscured (AA) | High | `/library` | `scroll-padding-bottom` = bar height + safe area (see `ui-designer-apple-liquid-glass/examples/glass-tab-bar.html`) |
| 2 | Filter chips are 28 px tall with 4 px gaps | 2.5.8 Target Size (AA): 24 px circles overlap | High | filter row | min-height 44 px, or 24 px with spacing so circles don't intersect |
| 3 | Accent text on glass falls to 3.5:1 over dark hero image | 1.4.3 Contrast (AA) | High | tab bar | glass tint ≥ 0.82 (now 0.85), verified by `contrast.test.mjs` |
| 4 | "Saved" confirmation not announced | 4.1.3 Status Messages (AA) | Medium | Save button | put the message in a `role="status"` region |
| 5 | Pillar icons announced as "image" | 1.1.1 Non-text Content (A) | Low | cards | `aria-hidden="true"` (icons are decorative; label is text) |

Automated: axe (wcag2a/aa, 21aa, 22aa) found #5 only. #1–#4 came from manual keyboard, zoom and screen-reader checks, which is why manual passes are required.
Retest: all fixed in the examples in this folder; the Playwright specs now pass.
