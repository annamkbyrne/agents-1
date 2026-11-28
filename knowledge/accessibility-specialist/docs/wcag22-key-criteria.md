# WCAG 2.2 key criteria for this app

Sources (read November 2026):
- What's new in WCAG 2.2: https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/
- Understanding 2.5.8 Target Size (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- Understanding 2.4.11 Focus Not Obscured (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html
- Understanding 3.3.8 Accessible Authentication (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html
- Apple HIG Accessibility: https://developer.apple.com/design/human-interface-guidelines/accessibility

WCAG 2.2 became a W3C Recommendation on 5 October 2023, adding 9 success criteria (and removing 4.1.1 Parsing).

## 2.5.8 Target Size (Minimum), AA
> "The size of the target for pointer inputs is at least 24 by 24 CSS pixels, except when:" **Spacing** (undersized targets positioned so a 24 CSS px circle centred on each doesn't intersect another target or circle); **Equivalent** (another control on the page meets it); **Inline** (in a sentence or constrained by line-height); **User agent control**; **Essential**.

Test: draw a 24 px diameter circle centred on each undersized target's bounding box; circles mustn't overlap other targets or circles. Apple's iOS default is 44×44 pt (minimum 28×28). We aim for 44.

## 2.4.11 Focus Not Obscured (Minimum), AA
> "When a user interface component receives keyboard focus, the component is not entirely hidden due to author-created content."

Typical failures: "sticky footers, sticky headers, and non-modal dialogs." For banners: make them modal, close on loss of focus, or "using scroll padding so the banner does not overlap other content." → Our glass tab bar and top bar need `scroll-padding-top/bottom` equal to their heights.

## 3.3.8 Accessible Authentication (Minimum), AA
> "A cognitive function test (such as remembering a password or solving a puzzle) is not required for any step in an authentication process unless that step provides at least one of the following:" **Alternative**, **Mechanism**, **Object Recognition**, **Personal Content**.

"Examples of mechanisms that satisfy this criterion include: support for password entry by password managers … and copy and paste." → Login must allow paste, use `autocomplete="username"`/`"current-password"`, and have no CAPTCHA puzzles.

## Other new 2.2 criteria
2.4.12 Focus Not Obscured (Enhanced, AAA); 2.4.13 Focus Appearance (AAA); 2.5.7 Dragging Movements (AA); 3.2.6 Consistent Help (A); 3.3.7 Redundant Entry (A); 3.3.9 Accessible Authentication (Enhanced, AAA).

## Contrast (as summarised by Apple HIG, WCAG AA)
Text up to 17 pt: 4.5:1. 18 pt+ or bold: 3:1. (WCAG large text = 24 CSS px, or 18.66 px bold.) UI components and focus indicators: 3:1 (WCAG 1.4.11).
