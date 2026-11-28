# Interaction states: Download button (download detail page)

Label pattern: "Download · Excel, 48 KB". Size: full width, min height 44 pt, solid accent background (content layer, not glass).

| State | Visual | Text | Screen reader |
|---|---|---|---|
| Default | Accent background, white text | Download · Excel, 48 KB | "Download, Excel, 48 kilobytes, button" |
| Pressed | 98% scale (no-preference motion only), darker accent | same | n/a |
| Focus | 3 px accent outline, 2 px offset | same | n/a |
| Loading | Spinner left of label, button disabled | Downloading… | live region: "Downloading" |
| Success | Check icon 2 s, then default | Downloaded | live region: "Downloaded" |
| Offline (not kept) | Muted background, still focusable | Download when online | "Unavailable offline" |
| Kept offline | Secondary button below: **Remove from device** | Open | n/a |
| Error | Danger text below button | "The download didn't finish. Try again." | live region (assertive) |
| Session expired | Login sheet, then auto-retry | n/a | focus moves into sheet |

Empty state (no downloads in a pillar): "No templates here yet. New ones arrive each month." Action: **Browse all downloads**.
