---
name: screen-reader-testing
description: "Test with VoiceOver, TalkBack and NVDA. Use before releases and for new components."
user-invocable: false
---

# Screen reader testing

- VoiceOver on iPhone (main client device), TalkBack on Android, VoiceOver or NVDA on desktop for the console.
- Check: page title and `<h1>` announced; landmarks navigable; buttons and links have clear names; images described; filters announce state; chat streaming announced politely (not every token); errors announced; Approve dialog is announced as a dialog and traps focus.
- Record issues with the screen reader, browser, steps and what was announced.

---
Owner: `accessibility-specialist`. Catalogue: `docs/expert-roster.md`.
