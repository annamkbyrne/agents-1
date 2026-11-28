---
name: design-tokens
description: "Define colours, type scale, spacing, radius and blur as CSS custom properties. Use when creating or changing the design system."
user-invocable: false
---

# Design tokens

File: `src/styles/tokens.css`. All UI values come from here; no hard-coded colours or sizes in components.

```css
:root {
  --color-bg: #f5f5f7; --color-surface: #ffffff; --color-text: #1d1d1f; --color-text-muted: #515154;
  --color-accent: #0a66c2; --color-danger: #c4271c;
  --glass-blur: 20px; --glass-tint: rgb(255 255 255 / 0.85); /* ≥ 0.82 keeps 4.5:1 over dark images */
  --radius-sm: 10px; --radius-md: 16px; --radius-lg: 24px;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-6: 24px; --space-8: 32px;
  --font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
}
@media (prefers-color-scheme: dark) { :root { --color-bg: #000; --color-surface: #1c1c1e; --color-text: #f5f5f7; --color-text-muted: #a1a1a6; } }
```
Values above are placeholders; Sable sets final brand values and checks contrast for every text/background pair.

---
Owner: `ui-designer-apple-liquid-glass`. Catalogue: `docs/expert-roster.md`.
