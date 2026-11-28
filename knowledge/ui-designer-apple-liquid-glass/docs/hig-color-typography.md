# Apple HIG: Color and Typography

Sources:
- https://developer.apple.com/design/human-interface-guidelines/color
- https://developer.apple.com/design/human-interface-guidelines/typography
(read November 2026)

## Color
- "Use color sparingly, especially on glass." "Apply color sparingly to the Liquid Glass material, and to symbols or text on the material."
- "Avoid relying solely on color to differentiate between objects, indicate interactivity, or communicate essential information."
- "Make sure all your app's colors work well in light, dark, and increased contrast contexts."
- "If you define a custom color, make sure to supply light and dark variants, and an increased contrast option for each variant."
- "By default, Liquid Glass has no inherent color, and instead takes on colors from the content directly behind it."
- "To emphasize primary actions, apply color to the background rather than to symbols or text." "Refrain from adding color to the background of multiple controls."
- On small glass elements (toolbars, tab bars), symbols and text are monochrome by default, "becoming darker when the underlying content is light, and lighter when it's dark."
- "Avoid redefining the semantic meanings of dynamic system colors." On the web: name tokens by purpose (`--color-text`, `--color-danger`), not by hue.

## Typography
- System families: **San Francisco** (SF Pro and variants) and **New York** (serif). On the web use the system stack (`-apple-system, BlinkMacSystemFont, system-ui`); don't ship SF font files.
- iOS default text size **17 pt**, minimum **11 pt**.
- iOS text styles (Large/default Dynamic Type size):

| Style | Weight | Size (pt) | Leading (pt) |
|---|---|---|---|
| Large Title | Regular | 34 | 41 |
| Title 1 | Regular | 28 | 34 |
| Headline | Semibold | 17 | 22 |
| Body | Regular | 17 | 22 |
| Callout | Regular | 16 | 21 |
| Footnote | Regular | 13 | 18 |

- "Avoid light font weights … prefer Regular, Medium, Semibold, or Bold … avoid Ultralight, Thin, and Light."
- Dynamic Type lets people resize text. On the web, set sizes in `rem` so they follow browser and OS text-size settings.

## Web mapping (1 pt ≈ 1 CSS px at 1× on iOS Safari)
`--text-large-title: 2.125rem` (34px) · `--text-title1: 1.75rem` (28) · `--text-headline: 1.0625rem` semibold (17) · `--text-body: 1.0625rem` (17) · `--text-callout: 1rem` (16) · `--text-footnote: 0.8125rem` (13).
