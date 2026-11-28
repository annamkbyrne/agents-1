# Example: a self-contained brief (sent to `pwa-mobile-expert`, task T7)

> **Goal.** Add "save for offline" support to the service worker for The Solo Journal.
>
> **Context you won't have otherwise.**
> - Design: `docs/design/save-offline.md` (Wren) and `docs/design/save-offline-arch.md` (architect). The architect decided: saved articles go in a cache named `saved-<userIdHash>`, separate from `pages-<sha>`, so deploys don't evict them.
> - Existing worker pattern: `knowledge/pwa-mobile-expert/examples/demo-site/sw.js`.
> - The page sends `{ type: "SAVE", url }` and `{ type: "CLEAR_PRIVATE" }` messages.
>
> **Constraints.** Never cache `/api/*`, `/login`, `/console/*`. Call `navigator.storage.persist()` after the first save. iOS installed PWAs can't request more than ~1 GB.
>
> **Output.** Changes to `public/sw.js` and `src/lib/offline.ts`, plus a unit test for the message handler. Don't commit.
>
> **Done when.** Saved article opens offline after a deploy; logout removes it; tests pass locally.
>
> End your reply with the Handoff block from CLAUDE.md.

What makes it good: it names files, carries the decisions already made, states limits, defines done, and asks for the Handoff, because the expert starts with no memory of this conversation.
