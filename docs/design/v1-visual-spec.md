# The Solo Journal: v1 visual spec

Author: Sable (UI). Status: draft for the frontend-engineer's buildability check. Input: Wren's `docs/design/v1-flows.md`. Files: `src/styles/tokens.css`, `src/styles/glass.css`, `tests/unit/contrast.test.ts`.
Sources: `knowledge/ui-designer-apple-liquid-glass/` (HIG Materials, Color, Typography; tested tab bar and contrast examples). Original styling only: our own SVG icons (Lucide-style, `currentColor`, 2 px stroke), no Apple assets.

## 0. Rules for every component

| Rule | Spec |
|---|---|
| Tokens only | No raw colours, sizes or shadows in components. Anything missing goes back to Sable. |
| Glass only on controls and navigation | Tab bar or sidebar, console composer bar, sheets, dialogs, install hint. Cards, rows, article bodies, banners that are not the install hint, diffs and chat bubbles are solid. |
| Max two blurred layers | Tab bar plus one other. While a sheet or dialog is open, set `data-overlay-open` on `<body>`: `glass.css` turns bar and banner solid so only the sheet blurs. |
| No muted text on glass | Dark `--color-text-muted` over a white photo is about 4.2:1 (fails). On glass use `--color-text`, `--color-accent` or a status colour. |
| Colour is never the only signal | Every status = icon + word (+ colour). Diff lines = marker character + line number (+ colour). Active tab = filled icon + bar (+ colour). |
| Targets | 44 px minimum (`--target-min`), 8 px (`--space-2`) between neighbours. |
| Focus | `outline: var(--focus-width) solid var(--color-focus); outline-offset: var(--focus-offset)` on `:focus-visible`. Ring colour is 3:1 on every surface (tested). |
| Scroll clearance | `scroll-padding-bottom: var(--tabbar-offset)` on the scroller; content `padding-bottom: calc(var(--tabbar-offset) + var(--space-8))`. Banners at the top use `scroll-padding-top` of their height. |
| Type | `--font-sans`; rem tokens only. Headline and body 1.0625rem, footnote 0.8125rem is the smallest size used. Use weights 400, 600, 700 (no light weights). Line height `--leading-body` for running text. Test at 200%. |
| Layers | `--z-sticky` < `--z-bar` < `--z-banner` < `--z-sheet` < `--z-dialog` < `--z-toast`. |

Breakpoints (media queries can't use variables): **below 768 px** is the phone layout, **768 px and up** is the tablet or desktop layout. Check 320 px and 200% text for both.

Dark mode, increased contrast and Reduce Transparency need no extra component CSS. Tokens flip with `prefers-color-scheme` and `prefers-contrast: more`. `glass.css` handles `prefers-reduced-transparency` and missing `backdrop-filter` (solid `--color-surface`).

### 0.1 Motion

| Where | Normal | Reduce Motion |
|---|---|---|
| Sheet, dialog, install hint enter | Rise 16 px plus fade, `--motion-base`, `--ease-out` (`sj-rise`) | Fade only, `--motion-fade` (150 ms) (`sj-fade`) |
| Button, card press | Card scales to 0.98 over `--motion-fast`; buttons change fill to the pressed token | No scale. Fill change only (instant) |
| Banner appear or clear | Instant (flows: removal is instant) | Same |
| Chat streaming, skeleton | No typing animation. Skeleton shimmer is opt-in inside `no-preference` only | Static block |

Only `transform` and `opacity` animate. Nothing flashes.

## 1. Layout frames

### 1.1 375 px (phone)

```
+-------------------------------+  safe-top
| Large title (--text-large-title)
| [banner slot: offline / update]   <- solid status banner, in content flow
| content, padding-inline --space-4
| ...
|        [install hint]            <- glass-banner--dock, above the bar
| ( Home | Library | Saved | Acct ) <- glass-bar--nav, floats --bar-gap from edges
+-------------------------------+  safe-bottom
```

### 1.2 768 px and up (tablet, desktop)

```
+----------------+------------------------------------------+
| ( sidebar )    | Large title                                |
| glass-bar--nav | banner slot                                |
| 240 px         | content, padding-inline --space-6          |
| Home           | reading column max --measure               |
| Library        | lists and console max 48rem, diffs 60rem   |
| Saved          |                          [install hint]    |
| Account        |                                            |
| (Console)      |                                            |
+----------------+------------------------------------------+
```
Content gets `margin-inline-start: calc(var(--sidebar-width) + 2 * var(--bar-gap))`. No bottom padding for the bar at this width.

## 2. Tab bar and sidebar (`.glass-bar.glass-bar--nav`)

| Property | Below 768 px | 768 px and up |
|---|---|---|
| Position | Fixed, `--bar-gap` from left, right and bottom (plus safe areas) | Fixed left column, `--sidebar-width` wide, `--bar-gap` from top and bottom |
| Size | `min-block-size: var(--tabbar-height)` (grows with text size) | Full height minus gaps |
| Radius | `--radius-lg` | `--radius-lg` |
| Items | 4 (client) or 5 (owner, Console last), equal width, column: icon 24 px above label | Rows, 44 px tall minimum (use 48), icon 24 px then label, `--space-3` padding-inline |
| Label | `--text-footnote`, weight 600, `--color-text`, wraps rather than clips at 200% | `--text-callout`, weight 600 |
| Active | `aria-current="page"`: `--color-accent` text and icon, filled icon variant, 3 px by 24 px accent bar (`--radius-pill`) on top edge | Accent text and icon, filled icon, 3 px accent bar on the start edge |
| Hover (pointer) | `--color-surface-2` fill at item radius `--radius-md` | Same |
| Pressed | `--color-surface-2` fill | Same |
| Focus | Focus ring on the item, offset inside the bar so it is not clipped | Same |

Notes: labels are always visible (never icon only). No badge in v1. Icons: home, two-column book (Library), bookmark, person, terminal prompt (Console), all `aria-hidden="true"`.

## 3. Cards and rows (solid content layer)

| Element | Spec |
|---|---|
| Card | `background: var(--color-surface)`, `border-radius: var(--radius-md)`, `padding: var(--space-4)`, `border: 1px solid var(--color-separator)`, gap `--space-3` between cards, `min-block-size: var(--target-min)` |
| Card title | `--text-headline`, weight 600, `--color-text` |
| Card meta | `--text-footnote`, `--color-text-muted`; type and topic always in words ("Article", "Pricing") |
| Link card pressed | Scale 0.98 (no-preference only); surface becomes `--color-surface-2` under Reduce Motion |
| Dark | Card is `--color-surface` on `--color-bg` (elevated grey on black), no shadow |
| List row | Same surface, `min-block-size: 56px`, 72 px for agent rows (whole row is the link). Trailing chevron is decorative. Saved marker is a bookmark icon plus the word "Saved". |
| Continue card (Home) | Card plus `<progress>` (track `--color-surface-2`, fill `--color-accent`, 8 px tall, `--radius-pill`) with visible "Lesson 3 of 6" |
| Empty state | Centered in the content area, title `--text-headline`, one line `--color-text-muted`, one primary or secondary button. Icon 32 px decorative above. |
| Skeleton | Blocks of `--color-surface-2` at the real item height and `--radius-sm`. Static under Reduce Motion. |
| Layout | 375: one column. 768: library and home lists stay one column up to 48rem wide; "Browse by topic" is two columns at both widths (each cell 44 px or taller). |

## 4. Buttons

All buttons: `min-block-size: var(--target-min)`, `padding-inline: var(--space-4)`, `border-radius: var(--radius-pill)`, `--text-body`, weight 600, `gap: var(--space-2)` for an icon. Full width in forms and dialogs at 375; auto width at 768 (never narrower than 96 px). Labels are verbs ("Publish", "Remove"), never "OK".

| Variant | Background | Text and icon | Pressed | Focus | Disabled (`aria-disabled="true"`, keeps focus) |
|---|---|---|---|---|---|
| Primary | `--color-accent` | `--color-on-accent` | `--color-accent-pressed` | Ring in `--color-focus`, offset outside | `--color-surface-2` fill, `--color-text-muted` text, no pointer events on activation; helper text states why |
| Secondary | `--color-surface-2` | `--color-accent` | Fill `--color-separator` over surface (or `--color-surface` under Reduce Transparency) | Same | Same as primary disabled |
| Destructive | `--color-danger` | `--color-on-danger` | `--color-danger-pressed` | Same | Same |
| Text button | none | `--color-accent`, underline on hover and focus | Underline plus `--color-accent-pressed` | Same | Muted text |

- One primary per view. Primary uses colour on the background, not on the text (HIG).
- **Cancel is a secondary button, never destructive.** Confirm of a consequential, non-destructive action (Publish) is primary. Remove, Remove all, Sign out, Reject are destructive.
- Loading: label changes to "Saving…" or "Working…", left spinner 20 px (`currentColor`, static dot ring under Reduce Motion), `aria-disabled`.
- Success flash on Download: check icon plus "Downloaded" for 2 s, same fill.
- Inside a status banner, secondary buttons use `--color-surface` fill with `--color-accent` text so they stay 4.5:1 on the banner tint.
- Download button (S6): full width, accent fill, label "Download · Excel, 48 KB". Offline and not kept: disabled style, label "Download when online".
- Segmented control (Type, Agents or Proposals): container `--color-surface-2`, `--radius-pill`; each segment 44 px tall, `--text-callout` weight 600, selected segment `--color-surface` fill plus `--color-accent` text and 1 px `--color-border-strong` outline (not colour alone). Radio group semantics.
- Inputs: `--color-surface` fill, 1 px `--color-border-strong` border (3:1 tested), `--radius-sm`, 44 px minimum, label above in `--text-callout` weight 600, error text in `--color-danger` with an alert icon and the words of the error.

## 5. Chips

Chips are 24 px tall visual height, `padding-inline: var(--space-2)`, `--radius-pill`, `--text-footnote` weight 600, a 16 px icon, the word. Status chips are not interactive. An interactive filter chip is 44 px tall (padding gives the target) with the same look.

| Chip | Fill | Text and icon | Icon |
|---|---|---|---|
| Pending | `--color-warning-bg` | `--color-warning` | clock |
| Published | `--color-success-bg` | `--color-success` | check |
| Rejected | `--color-danger-bg` | `--color-danger` | x in circle |
| Out of date | `--color-surface-2` | `--color-text-muted` | refresh arrow |
| Type (Article, Training, Download) | `--color-surface-2` | `--color-text` | document, play, arrow-down-to-line |
| Model ("Sonnet 5.5") | `--color-surface-2` | `--color-text` | none |
| Risk badge ("Touches files outside src/content") | `--color-warning-bg` | `--color-warning` | triangle with bar |
| File action (Create, Update, Delete) | `--color-success-bg`, `--color-info-bg`, `--color-danger-bg` | matching text token | plus, pencil, trash |

All chip text pairs are asserted at 4.5:1 in light, dark and increased contrast.

## 6. Banners

Status banners are **solid** (content layer) and sit in the banner slot under the title, in flow, full width of the content column. Common: `padding: var(--space-3) var(--space-4)`, `border-radius: var(--radius-md)`, 20 px leading icon (`aria-hidden`), text `--text-callout` in `--color-text`, the status colour on the icon and a bold lead word, no border. Layout: icon, text, then action button on the end at 768 and under the text at 375.

| Banner | Fill | Icon and lead | Copy and action | ARIA | Dismiss |
|---|---|---|---|---|---|
| Offline | `--color-warning-bg` | `--color-warning`, wifi-off, bold "Offline." | "You're offline. Saved items are still available." | `role="status"` polite | Not dismissible while offline |
| Back online | `--color-success-bg` | `--color-success`, check, bold "Back online." | "You're back online." | polite | Clears after 4 s, instantly |
| Update ready | `--color-info-bg` | `--color-info`, refresh, bold "Update." | "A new version is ready." Button **Refresh** (secondary-in-banner) | polite, no focus steal | Stays until Refresh |
| Install hint | **Glass** `.glass-banner.glass-banner--dock` | `--color-accent` app icon, text in `--color-text` | "Add The Solo Journal to your Home Screen for quicker access." Buttons **Show me how** (primary, small) and **Not now** (text button), each 44 px | polite, no focus steal | Not now hides for good |
| Session expired | **Glass sheet** `.glass-sheet` (not a banner) | `--color-danger` lock icon beside the title | Title "Sign in again". Body "Your session ended. Sign in to carry on where you were." Field, **Sign in** primary | Focus moves into the sheet; focus trapped | n/a |
| Error (inline) | `--color-danger-bg` | `--color-danger`, alert icon, bold "Error." | Plain sentence from the flows | `role="alert"` | Stays until fixed |
| Risk banner (S12) | `--color-warning-bg` | `--color-warning`, triangle, bold "Check carefully." | "1 file is outside src/content. Check it carefully." | static text | n/a |
| Stale and protected-file (S12) | `--color-warning-bg` | triangle | Copy from flows; Approve disabled | `role="status"` | n/a |
| Published (S12) | `--color-success-bg` | check, bold "Published." | "Published. Commit a1b2c3d. Live in about a minute." Links **View on GitHub**, **Back to chat** | receives focus | n/a |

Layout: 375 stacks icon and text, action goes below at full width (44 px). 768: icon, text, action in one row, max width of the content column. The install hint at 768 floats bottom start of the content area, `max-inline-size: 28rem`.

## 7. Approve dialog (S13, `.glass-sheet.glass-sheet--dialog`)

Markup: `<dialog>` or `role="dialog"` with `aria-labelledby` (title), `aria-describedby` (body). `::backdrop` and the scrim use `--color-scrim`. Background inert. `data-overlay-open` on body while open.

| Part | Spec |
|---|---|
| Container | Centered, `inline-size: min(100% - 2 * var(--space-4), 26rem)`, `padding: var(--space-6)`, `--radius-lg`, glass tint. Same size at 375 and 768 (never a bottom sheet for confirmations). |
| Title | "Publish this change?" `--text-headline`, weight 600 (use `--text-title1` for nothing here; one heading level inside the dialog) |
| Body | `--text-body`, `--color-text`: "This commits 3 files to the main branch. Netlify will deploy it to clients in about a minute." Max 3 lines at 375. |
| Buttons | Row, `gap: var(--space-2)`, two equal buttons. DOM order: **Cancel** (secondary, initial focus), **Publish** (primary). Reject dialog: Cancel (secondary), **Reject** (destructive). Remove and Sign out: same with destructive confirm. |
| Narrow text (320 px or 200% text) | Buttons stack in DOM order, Cancel first, each full width |
| Motion | `sj-rise`, or fade under Reduce Motion. No scale or bounce. |
| Contrast | Text over the glass over the scrim and the page: tested against the lightest and darkest backdrops (section 11). |

Wireframe (375 px, light):

```
        (scrim --color-scrim over the page)
   +------------------------------------+
   |  Publish this change?              |
   |                                    |
   |  This commits 3 files to the main  |
   |  branch. Netlify will deploy it to |
   |  clients in about a minute.        |
   |                                    |
   |  [ Cancel ]        [ Publish ]     |
   +------------------------------------+
```

## 8. Diff view (S12)

Each file is a section: `h2` path (`--font-mono`, `--text-callout`, weight 600, wraps with `overflow-wrap: anywhere`), then chips (action, flags) and "+12 −3" in `--text-footnote` (words available to AT: "12 added, 3 removed"), then the diff region.

| Part | Spec |
|---|---|
| Region | `tabindex="0"`, `role="region"`, `aria-label="Changes to <path>"`. `overflow: auto` both axes (the only horizontal scroll in the app). `background: var(--color-surface)`, `border: 1px solid var(--color-border-strong)`, `border-radius: var(--radius-sm)`. Max height 70 dvh. |
| Line | Grid: line number column (`min-inline-size: 4ch`, right aligned, `--color-text-muted`, not selectable), marker column (2ch), code (`white-space: pre`). `--font-mono`, `--text-footnote`, `line-height: var(--leading-body)`. |
| Added | Background `--diff-add-bg`, marker "+" in `--color-success` weight 700, code `--color-text`, 3 px start edge in `--color-success` |
| Removed | Background `--diff-remove-bg`, marker "−" in `--color-danger` weight 700, code `--color-text`, 3 px start edge in `--color-danger` |
| Context | Surface background, two spaces for the marker, code `--color-text` |
| Hunk header | `--color-surface-2` fill, `--color-text-muted` text ("@@ line 12 @@") |
| Collapse button | 44 px, secondary text button with chevron and "Hide changes" or "Show changes", `aria-expanded`. Files start expanded. |
| Approve gate | Checkbox row 44 px minimum ("I've read all 3 file changes"), then **Reject** (secondary) and **Approve and publish** (primary) at the end of content, 8 px apart. 375: stacked, Approve first visually below Reject in DOM order; 768: side by side, Reject then Approve, aligned to the end. Disabled Approve uses `aria-disabled` and helper text in `--color-text-muted`. |

Layout: 375 shows about 34 characters before scrolling; that is accepted, no wrapping. 768: region up to 60rem wide, in the content column. Dark: tinted dark greens and reds (`--diff-add-bg`, `--diff-remove-bg` flip with the scheme).

## 9. Console chat

| Part | Spec |
|---|---|
| Navigation bar | Solid (`--color-bg`), not glass, so the muted subtitle stays legal: Back button (44 px, label "Agents"), title agent first name `--text-headline`, subtitle model in `--text-footnote` `--color-text-muted` |
| Log | `role="log"`, `padding-inline: var(--space-4)`, gap `--space-3`, max column `48rem` centred at 768. Bottom padding `calc(var(--tabbar-offset) + composer height + var(--space-4))`. |
| Agent bubble | Left, `--color-surface-2` fill, `--color-text`, `--radius-lg` with start-bottom corner `--radius-sm`, `padding: var(--space-3) var(--space-4)`, `max-inline-size: min(85%, var(--measure))`, `--text-body` |
| Owner bubble | Right, `--color-accent` fill, `--color-on-accent` text, same radii mirrored, same max width |
| Sender line | Above each bubble group: "Wren" or "You" plus time, `--text-footnote`, `--color-text-muted` (on `--color-bg`). The sender word is also in the accessible name. |
| Thinking | Agent bubble with static "…" and visually hidden "Wren is thinking" |
| Streaming | Same agent bubble, `aria-busy="true"`, **Stop** button below the log |
| Code in replies | `--font-mono`, `--color-surface` fill inside the bubble, 1 px `--color-border-strong`, scrolls inside its own region |
| Error in log | Full-width bubble `--color-danger-bg`, alert icon plus text in `--color-danger`, **Try again** button |
| Proposal card | Solid card (section 3) in the log, title `--text-headline`, line "Wren · 1 file", Pending chip, risk badge, primary **Review changes** |
| Tool step | Centered `--text-footnote` `--color-text-muted` line on the page background |
| Composer | `.glass-bar.glass-bar--dock`, `--radius-lg`, sits above the tab bar at 375 (`inset-block-end: var(--tabbar-offset)` plus `--space-2`) and at the bottom of the column at 768. Inner textarea: `--color-surface` fill, 1 px `--color-border-strong`, `--radius-md`, 44 px min, grows to 6 lines. **Send** primary pill 44 px (label "Send"), becomes **Stop** secondary while streaming. Counter at 7,500+ characters in `--color-text` on the glass (not muted). |
| Keyboard | Bar rises with the visual viewport (`visualViewport`), never hidden |

375: composer is full width minus `--bar-gap`; Send is an icon plus the word. 768: composer is as wide as the log column.

Over-glass count in chat: tab bar and composer are the two layers. A session-expired sheet makes both solid (`data-overlay-open`).

## 10. States checklist for the frontend-engineer

Each component ships these, using tokens: default, hover (pointer only), pressed, focus-visible, disabled (`aria-disabled`), loading, error, empty. Reduce Motion, Reduce Transparency, increased contrast, dark and 200% text are verified in Playwright with `emulateMedia` and a screenshot per frame (qa-engineer).

## 11. Contrast record

Asserted by `tests/unit/contrast.test.ts` in light, dark, light and dark with `prefers-contrast: more`. Thresholds: 4.5:1 for text and meaningful icons, 3:1 for control boundaries and the focus ring.

| Group | Pairs |
|---|---|
| Text on solid | `--color-text` on bg, surface, surface-2, the four status backgrounds, both diff backgrounds. `--color-text-muted` on bg, surface, surface-2, diff backgrounds. |
| Colour on solid | `--color-accent` on bg, surface, surface-2, info-bg. `--color-danger` on bg, surface, surface-2, danger-bg, diff-remove-bg. `--color-success` on bg, surface, surface-2, success-bg, diff-add-bg. `--color-warning` on bg, surface, surface-2, warning-bg. |
| On fills | `--color-on-accent` on accent and accent-pressed. `--color-on-danger` on danger and danger-pressed. |
| UI (3:1) | `--color-border-strong` on bg and surface. `--color-focus` on bg, surface, surface-2, status and diff backgrounds. |
| Over glass | `--color-text`, accent, danger, success, warning at 4.5:1 and the focus ring at 3:1, over black, white, mid grey, red, blue, green and yellow backdrops, with the glass tint at 0.85 (light, dark) and 0.94 (increased contrast). Tint must stay at or above 0.82. |

Hand-calculated spot values (approximate, for review; the test is the authority): accent on white 6.97, on bg 6.5; danger on white 6.5; white on accent 6.97; success on success-bg 5.8; warning on warning-bg 6.2; danger on danger-bg 5.7; border-strong on bg 3.16 (the tightest 3:1 pair); light danger and success over glass above black about 4.6 (the tightest 4.5:1 pairs).

Known limits: muted text is not allowed on glass (dark muted over a white photo is about 4.2:1). Pillar colours are not defined in v1 (topics are words only).

## 12. Open questions

| # | Question | For |
|---|---|---|
| 1 | Manual light or dark override per device? Tokens would need a duplicate `[data-theme]` block. Not built; system setting only for v1. | owner, frontend-engineer |
| 2 | Icon set: Lucide (MIT) vs our own SVGs. This spec assumes Lucide-style names; confirm and add the licence note. | frontend-engineer, owner |
| 3 | Install-hint "app icon" needs the final icon from the pwa-mobile-expert. | pwa-mobile-expert |
| 4 | `data-overlay-open` on `<body>` is a new contract with the dialog and sheet components. | frontend-engineer, agent-console-engineer |
| 5 | Tests were written but not run in this session (no shell). Run `npx vitest run tests/unit/contrast.test.ts`. | qa-engineer |
