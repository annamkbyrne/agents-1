# Apple HIG: Materials and Liquid Glass

Source: https://developer.apple.com/design/human-interface-guidelines/materials (read November 2026)

## What Liquid Glass is
- "Liquid Glass is a dynamic material that unifies the design language across Apple platforms, allowing you to present controls and navigation without obscuring underlying content."
- "Liquid Glass forms a distinct functional layer for controls and navigation elements — like tab bars and sidebars — that floats above the content layer, establishing a clear visual hierarchy between functional elements and content."

## Where to use it
- Use it for **controls and navigation** (tab bars, toolbars, sidebars, sheets).
- **"Don't use Liquid Glass in the content layer."** Use standard materials for content-layer elements such as app backgrounds.
- Exception: transient controls in the content layer (sliders, toggles) take on a glass look while being activated, to emphasise interactivity.
- **"Use Liquid Glass effects sparingly."** "Overusing this material in multiple custom controls can provide a subpar user experience by distracting from that content. Limit these effects to the most important functional elements in your app."

## Variants
| Variant | Behaviour | Use for |
|---|---|---|
| Regular | "Blurs and adjusts the luminosity of background content to maintain legibility" | Components with a lot of text: alerts, sidebars, popovers, or when the background could hurt legibility |
| Clear | "Highly translucent", keeps rich backgrounds visible | Components floating over media (photos, video) |

- With the clear variant over bright content, "consider adding a dark dimming layer of 35% opacity."
- Scroll edge effects "further enhance legibility by blurring and reducing the opacity of background content."

## Accessibility
- Variants change appearance when people "turn on accessibility settings that reduce transparency or increase contrast in the interface." On the web, mirror this with `prefers-reduced-transparency` and `prefers-contrast: more`.

## How this applies to The Solo Journal (web)
- Glass on: bottom tab bar, top navigation bar, sheets, the install hint, the Agent Console composer bar.
- Solid on: article bodies, cards in lists, downloads pages (content layer).
- Regular-style glass (strong blur plus tint) for anything with text. Avoid clear-style glass except over hero images, with a 35% dark scrim.
