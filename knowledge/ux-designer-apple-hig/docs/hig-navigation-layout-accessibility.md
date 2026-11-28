# Apple HIG: Tab bars, Layout and Accessibility

Sources:
- https://developer.apple.com/design/human-interface-guidelines/tab-bars
- https://developer.apple.com/design/human-interface-guidelines/layout
- https://developer.apple.com/design/human-interface-guidelines/accessibility
(read November 2026)

## Tab bars
- "Use a tab bar to support navigation, not to provide actions." (No "New" or "Share" buttons in the tab bar.)
- "Use the appropriate number of tabs required to help people navigate your app."
- "Include tab labels to help with navigation." Icons plus labels, never icons alone.
- "Make sure the tab bar is visible when people navigate to different sections of your app."
- "Use a badge to indicate that critical information is available." (Use sparingly, e.g. new resources this month.)
- "A tab bar floats above content at the bottom of the screen. Its items rest on a Liquid Glass background that allows content beneath to peek through."

## Layout
- "Respecting the safe area is essential to make sure system UI and hardware features like the Dynamic Island don't obstruct content and controls." Web: `viewport-fit=cover` plus `env(safe-area-inset-*)`.
- "Order content by relative importance." "Group related items." "Align elements to make them easier to scan, and use indentation to convey hierarchy."
- "Determine layout based on size classes, not device type or orientation." Web: use container and width queries, not user-agent sniffing.
- "Keep functionality the same as size classes change."
- "Differentiate controls from content." "Instead of applying a solid or semi-opaque background color beneath controls, use a scroll edge effect to visually elevate controls above content."

## Accessibility
- Control size on iOS: **default 44×44 pt, minimum 28×28 pt**. ("Strive to meet the recommended minimum control size … comfortable for all when tapping and clicking.") WCAG 2.2's 24×24 px is the legal floor; aim for 44.
- Contrast (WCAG AA as quoted by Apple): text up to 17 pt **4.5:1**; 18 pt+ or bold **3:1**.
- "Ideally, give people the option to enlarge text by at least 200 percent."
- Reduce Motion: "reduce automatic and repetitive animations, including zooming, scaling, and peripheral motion."
- "Describe your app's interface and content for VoiceOver." Every control needs a clear label.
- "Convey information with more than color alone … Offer visual indicators, like distinct shapes or icons."
