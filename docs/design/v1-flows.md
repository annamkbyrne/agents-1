# The Solo Journal: v1 flows, states and copy

Author: Wren (UX). Status: draft for Sable (visuals), content-editor (copy review) and frontend-engineer (buildability check). Mobile first at 375 px; check 320 px and 200% text.
Sources: `docs/01`-`05`, `knowledge/ux-designer-apple-hig/` (tab bars, layout, accessibility, onboarding, approve-proposal flow, download states), Apple HIG.

## 0. Scope and assumptions

- Client login is the **access-code option (B)** from `docs/03`. If the owner picks Netlify Identity instead, only the Login screen changes (S1).
- Owner login is separate: its own password and a 12-hour session. Client sessions last 30 days.
- Per-client data in v1 lives **on the device**: saved items (IndexedDB and Cache API) and training progress. No new store is needed.
- Colour is never the only signal. Every status has text plus an icon or marker.
- No fake system UI: no status bar, no native-looking share sheet, no App Store claims. The iPhone install guide uses our own labelled illustrations.

## 1. Information architecture

```
Tab bar (clients)      Home | Library | Saved | Account
Tab bar (owner)        Home | Library | Saved | Account | Console
Signed out             Login (no tab bar)
```

| Tab | Root screen | Pushed screens (back is always top-left, labelled with the previous title) |
|---|---|---|
| Home | S2 Home | Article S4, Training S5 then Lesson S5b, Download S6, Library filtered by topic |
| Library | S3 Library | Article S4, Training S5 then Lesson S5b, Download S6 |
| Saved | S7 Saved | Article S4, Training S5, Download S6 (opened from saved copy) |
| Account | S8 Account | Install guide (iPhone sheet), Sign out dialog |
| Console (owner) | S10 Console (Agents and Proposals) | Chat S11, Review S12, Approve dialog S13 |
| none | S9 Offline page | shown when a page isn't cached |

Rules

| Rule | Detail |
|---|---|
| Tab bar | Icon plus label on every tab, never icon only. Actions never go in the tab bar. Visible on every screen except Login. Console tab exists only in an owner session; a client who types `/console` gets the S10 "Owner only" state. |
| Tab behaviour | Each tab keeps its own back stack. Tapping the active tab pops to its root, or scrolls to top if already there. |
| Wide screens | Under 768 px: bottom tab bar above the home indicator (`env(safe-area-inset-bottom)`). 768 px and up: the same items, same order, as a left sidebar. Same labels. |
| Titles | Large title on root screens (collapses on scroll; instant swap under Reduce Motion). Detail screens show the item title as the page `h1`. |
| Reach | Any item is at most 3 taps from Home: Home, Library or pillar shortcut, item; a lesson is Home, Library, Training, Lesson (3). |
| Topic labels (client words) | Pricing, Marketing, Sales, Cash flow, Systems and time, Hiring and delegating, AI and automation. Same label everywhere. Slugs come from `content-modeling` (only `offer-pricing` is fixed so far). |
| Type labels | Articles, Trainings, Downloads. Same words in filters, rows, headings and VoiceOver labels. |
| Help | A "Help" link sits at the bottom of every screen's content, same place each time (WCAG 3.2.6). |

## 2. Shared patterns (apply to every screen)

### 2.1 Targets, focus, motion

| Topic | Spec |
|---|---|
| Targets | Every tap target is at least 44 x 44 pt with 8 pt gaps. Rows, chips, tabs, close buttons and checkbox labels included. WCAG floor is 24 px; we aim for 44. |
| Focus | Visible 3 px focus ring with 2 px offset on every control. Sticky bars and banners must not cover the focused element: use `scroll-padding-top/bottom` equal to bar heights (WCAG 2.4.11). |
| Route change | Move focus to the new screen's `h1` (`tabindex="-1"`), update `document.title`, announce nothing extra. First focusable item on every page is a "Skip to content" link. |
| Dialogs and sheets | Trap focus, close on Escape, initial focus on the safe action (Cancel), return focus to the control that opened them. Background is `inert`. |
| Reduce Motion | Slides, zooms, scale on press and large-title collapse become an instant change or a fade of 150 ms or less. Skeleton shimmer becomes a static block. Spinners become the static text "Loading…" or "Working…". Auto-scroll is instant. Respect `prefers-reduced-motion`. |
| Reduce Transparency | Glass surfaces switch to solid tokens (Sable). Text contrast stays 4.5:1 (3:1 for large text and UI parts) in light and dark. |
| Text size | Layout holds at 200% text and 320 px width; no horizontal scroll except code, diffs and tables inside their own focusable scroll container. |

### 2.2 App-wide states

| State | Where | Behaviour and copy | Live region |
|---|---|---|---|
| Offline banner | Top of content, below the title, never over the tab bar | "You're offline. Saved items are still available." Not dismissible while offline. Offline is detected from failed requests plus the `online`/`offline` events (not `navigator.onLine` alone). | `role="status"` polite, announced once on change |
| Back online | Same banner position | "You're back online." Clears after 4 s; the removal is instant, not animated. | polite |
| Update ready | Same position | "A new version is ready." Button **Refresh**. Never reloads by itself. | polite |
| Session expired | Sheet over the current screen | Title "Sign in again". Body "Your session ended. Sign in to carry on where you were." Same fields as S1. After success the failed action retries once and focus returns to where it was. Unsaved input (chat draft, checkbox) is kept. | focus moves into the sheet |
| Loading, lists | Skeleton rows (3 to 6) | Container `aria-busy="true"`. A visually hidden status says "Loading" only if the wait is over 1 s. | polite |
| Loading, button | Button shows "Working word…" (for example "Saving…"), disabled via `aria-disabled` so it keeps focus | Result is announced ("Saved for offline"). | polite |
| Generic error | Inline, near what failed, with one action | What happened and what to do (see each screen). | `role="alert"` assertive for failed actions; polite for passive load failures |
| Install hint | Card above the tab bar, only after the client has read one item, only when not already installed | "Add The Solo Journal to your Home Screen for quicker access." Buttons **Show me how** (opens S8 install section) and **Not now** (hides it for good; Account keeps the help). | polite, not focus-stealing |

### 2.3 Destructive and consequential actions

Every one asks first, with a verb button (never "OK"), Cancel as initial focus, and Cancel never styled as destructive: Remove saved item, Remove all saved items, Sign out, Reject proposal, Publish proposal.

## 3. Screens

Format for each: states table, then focus order, live regions, Reduce Motion, targets. "n/a" is allowed only with a reason.

### S1 Login (`/login`)

Two views on one route: **Client** (default) and **Owner** (link "Owner sign in", own `h1`). No tab bar. Rate limits (Netlify rule: 10 requests per 60 s per IP) and lockout (5 failures from one IP in 15 min, then 15 min refusal) apply to both views. The screen never says whether a code exists, is expired or was revoked.

| State | What the user sees | Copy |
|---|---|---|
| Default (empty) | `h1` "The Solo Journal". Intro line. Field "Access code" (type password with **Show** toggle, paste allowed, `autocomplete="current-password"`). Button **Sign in**. Link **Owner sign in**. Help link. | Intro: "Private resources for VIP clients." Owner view `h1`: "Owner sign in", field "Owner password", link "Client sign in". |
| Empty submit | Inline error under field, field focused | "Enter your access code." (owner: "Enter your password.") |
| Loading | Button disabled, text changes | "Checking…" |
| Wrong code or password | Inline error, field keeps its value and focus, text selected | "That code didn't work. Check it and try again." (owner: "That password didn't work. Try again.") |
| Rate-limited (429) | Alert above the button; **Sign in** stays disabled until the `retry-after` time passes (no per-second countdown announced) | "Too many tries. Wait a minute, then try again." |
| Lockout | Alert; field and button disabled | "Sign-in is paused for 15 minutes after several tries. Try again later, or contact your Solo Journal host." Help link stays active. |
| Server error | Alert, form stays editable | "Something went wrong on our side. Nothing was lost. Try again in a minute." |
| Offline | Banner; **Sign in** `aria-disabled` | "You're offline. Connect to sign in." Saved items need a signed-in session; if one is still valid the app opens normally and this screen isn't shown. |
| Signed out by expiry | Notice above field, then S1 | "You've been signed out. Sign in to continue." After sign-in, return to the page they were on. |
| After sign out | Notice | "You've signed out." |
| Success | Client goes straight to Home (no carousel, no tour). Owner goes to Home with the Console tab present. | none |

Notes
- Focus order: skip link, `h1`, access code field, Show toggle, Sign in, Owner sign in, Help. On error, focus returns to the field and the error is linked with `aria-describedby`.
- Live regions: errors `role="alert"`; "Checking…" is polite. Label is a visible `<label>`, not a placeholder.
- WCAG 3.3.8: no puzzles or memory tests; paste and password managers work.
- Reduce Motion: no shake on error; the error text and an error icon are the signal.

### S2 Home (tab Home)

Large title "Home". Sections (each an `h2`): **Continue your training** (only when a training is in progress), **New this month**, **Browse by topic** (seven links in a two-column grid, each 44 pt tall or more).

| State | What the user sees | Copy |
|---|---|---|
| Default | Continue card (title, "Lesson 3 of 6", button **Continue**), up to 6 new items as rows (type, title, topic, time or size, "Saved" marker if kept), seven topic links. Install hint appears after the first item is read. | Section titles as above. |
| Empty (nothing new, no training started) | "Continue" section is omitted without comment. New section shows one message and one action. | "Nothing new this month yet. Browse the library." Action: **Browse the library**. |
| Loading | Skeleton card and 3 skeleton rows; topics render at once (static). | none |
| Error | Replaces the New section only; topics still work | "We couldn't load this month's resources. Try again." Action: **Try again**. |
| Offline | Offline banner. Last cached page shows (stale-while-revalidate). Items not saved or cached carry the label "Needs connection". | Tapping such an item opens S9 with the item name in the message. |

Notes
- Focus order: skip link, `h1`, offline or update banner, Continue card, New items (top to bottom), topic links, install hint, Help, tab bar.
- Live regions: banners polite; error alert polite (passive load failure).
- Reduce Motion: no card entrance animation; Continue progress bar fills instantly.
- A badge on a tab only for critical information. v1 uses none.

### S3 Library (tab Library)

Large title "Library". Controls in order: search field, **Type** segmented control (All | Articles | Trainings | Downloads), **Topic** menu button ("Topic: All", opens a sheet with eight radio options: All topics and the seven). Summary line shows the active filters and a **Clear filters** button. Results are rows, newest first. The search index is a build-time JSON file loaded on first use; the private index is served behind the gate.

| State | What the user sees | Copy |
|---|---|---|
| Default | All items, count line, rows with type icon plus label, title, topic, meta ("6 min read", "6 lessons", "Excel, 48 KB"), Saved marker. | Count: "24 resources". With filters: "5 results for Pricing, Downloads". |
| Empty: filters or search match nothing | Message in place of rows, search text kept | "No results for "pricng". Check the spelling or clear your filters." Action: **Clear filters**. |
| Empty: a topic and type has no content yet | Message | "No templates here yet. New ones arrive each month." (type word varies: articles, trainings, templates for downloads). Action: **Browse all downloads** (switches type to Downloads, topic to All). |
| Empty: library has no items | Message | "The library is being stocked. New resources arrive each month." No action; Home link is in the tab bar. |
| Loading | Skeleton rows. Search field is usable at once; results wait for the index. | Hidden status if over 1 s: "Loading the library". |
| Error: index fails | Search field disabled; browse by topic and type still works if the list loaded | "Search isn't available right now. You can still browse by topic." Action: **Try again**. |
| Error: list fails | Message with action | "We couldn't load the library. Try again." |
| Offline | Banner. Filters and search work if the index was cached. If not, search is disabled. Uncached items are labelled "Needs connection". | "Search needs a connection the first time you use it." |

Notes
- Focus order: skip link, `h1`, banner, search, Type control, Topic button, Clear filters, count, rows, tab bar. After a filter change focus stays on the control that changed.
- Live regions: results count in a polite status ("5 results for Pricing, Downloads"); announced after typing pauses for 500 ms, not on each key.
- Segmented control is a radio group (arrow keys). Topic sheet traps focus and closes on **Done**.
- Reduce Motion: sheet fades instead of sliding; results swap without animation.
- Search input is `type="search"` with a visible label "Search the library".

### S4 Article (`/library/articles/:slug`)

Back button top-left, labelled with the previous title ("Library", "Home" or "Saved"). Page `h1` is the article title. Meta line: topic, reading time, updated date. Body at 60 to 75 characters per line, `rem` units. Under the body: **Save for offline**, then "Next up" (one suggested item from the same topic), then the install hint if due.

| State | What the user sees | Copy |
|---|---|---|
| Default | Title, meta, body, save button, next suggestion. | Save button: "Save for offline". |
| Saving | Button disabled, spinner left | "Saving…" then "Saved for offline" (check icon). Secondary button **Remove from device** appears. |
| Empty: item missing or retired | Message in the page | "This article is no longer available." Action: **Back to the library**. |
| Loading | Skeleton: title bar and 6 text lines | none |
| Error: load | Message and actions | "We couldn't open this article. Try again." Actions: **Try again**, **Back**. |
| Error: save | Inline under the button, assertive | "We couldn't save this. Try again." |
| Error: no space | Inline | "Your phone has no room to save this. Remove a saved item, then try again." Link: **Open saved items**. |
| Offline, saved | Opens normally, banner shown, button reads "Saved for offline" | none beyond banner |
| Offline, not saved or cached | S9 variant in place | "This article isn't saved on your phone. Connect to read it, or open something you've saved." Action: **Open saved items**. |
| Offline, tapping Save | Inline | "Connect to save this for offline." |

Notes
- Focus order: skip link, Back, `h1`, body links in reading order, Save, Remove (if shown), Next up, install hint, Help, tab bar. Headings: one `h1`, `h2` for sections, no skipped levels. Images have alt text; decorative images use `alt=""`.
- Live regions: save progress and result polite; save failure assertive.
- Reduce Motion: no parallax or reveal on images.

### S5 Training overview and S5b Lesson

**Overview** (`/library/trainings/:slug`): `h1` title, summary, progress ("2 of 6 lessons done" with a labelled `<progress>`), primary button **Continue lesson 3** (or **Start lesson 1**), ordered list of lessons (number, title, minutes, status text "Not started", "In progress" or "Done" with icon), **Save text and worksheets for offline**.
**Lesson** (`/library/trainings/:slug/:lesson`): Back to the overview, `h1` lesson title, video (captions on, transcript link) or text, worksheet links, **Mark lesson as done**, **Next lesson** link.
Progress is stored on this device in v1 (see open questions).

| State | Screen | What the user sees | Copy |
|---|---|---|---|
| Default | Overview | Progress, Continue button, lesson list. | "2 of 6 lessons done" |
| Default | Lesson | Content, Mark as done, Next lesson. | Button: "Mark lesson as done". After tap: "Lesson done" (check) and a secondary **Mark as not done**. |
| Empty | Overview, no lessons published | Message, no Continue button | "Lessons are on their way. Check back soon." |
| Loading | Both | Skeleton header and rows (overview); skeleton video box and lines (lesson). Video loads on tap, not automatically. | none |
| Error | Overview | Message and action | "We couldn't open this training. Try again." |
| Error | Lesson video | Inline in the video box | "The video didn't load. The transcript is below." Action: **Try again**. |
| Complete | Overview after last lesson | Message, focus moves to it | "You finished this training. Nice work." Action: **Next up: <title>**. |
| Offline | Overview | Banner. Lessons that were saved show "Saved"; others show "Needs connection". | none |
| Offline | Lesson, saved | Text and worksheets open. Video is not saved in v1. | "Video needs a connection. The transcript is below." |
| Offline | Lesson, not saved | S9 variant | "This lesson isn't saved on your phone. Connect to open it, or open something you've saved." |
| Saving | Overview | As S4 | "Saving…", "Saved for offline", errors as S4. |

Notes
- Focus order (overview): skip link, Back, `h1`, progress, Continue, lesson links in order, Save, Help, tab bar. (Lesson): Back, `h1`, video controls, transcript, worksheet links, Mark as done, Next lesson.
- Live regions: "Lesson done" and "2 of 6 lessons done" polite. Completion message polite and receives focus.
- Video: native controls, captions required, no autoplay. Reduce Motion: no autoplay or looping previews.

### S6 Download detail (`/library/downloads/:slug`)

Back, `h1` title, type and size line ("Excel, 48 KB"), description, preview image if any (alt text), one primary button. States for the button are from `knowledge/ux-designer-apple-hig/examples/states-download-button.md`.

| State | What the user sees | Copy |
|---|---|---|
| Default | Full-width button, min height 44 pt, accent fill. Secondary **Keep offline** below. | "Download · Excel, 48 KB" (VoiceOver: "Download, Excel, 48 kilobytes, button") |
| Pressed and focus | Darker fill (no scale under Reduce Motion), 3 px focus ring | same |
| Loading | Spinner left, `aria-disabled` | "Downloading…" |
| Success | Check for 2 s, then default | "Downloaded" |
| Keeping | Secondary shows progress | "Keeping offline…" then "Kept offline". Primary becomes **Open**; secondary becomes **Remove from device**. |
| Empty: item retired | Message | "This download is no longer available." Action: **Back to downloads**. |
| Loading (page) | Skeleton title, lines and button | none |
| Error: download | Danger text below the button, assertive | "The download didn't finish. Try again." |
| Error: keep offline | Inline | "We couldn't keep this offline. Try again." or, if storage is full, "Your phone has no room to keep this. Remove a saved item, then try again." |
| Offline, not kept | Muted button, still focusable | "Download when online" (VoiceOver: "Unavailable offline") |
| Offline, kept | Opens from the device | button: "Open" |
| Session expired | Sign-in sheet, then the download retries | see 2.2 |

Notes
- Focus order: skip link, Back, `h1`, file info, primary, secondary, Help, tab bar. After Remove, focus returns to the primary button.
- Live regions: "Downloading", "Downloaded" polite; errors assertive.
- Reduce Motion: check icon appears without a pop. File type and size are in the link text, never icon only.

### S7 Saved (tab Saved)

Large title "Saved". Rows grouped by recency, each with type label, title, size, and a visible **Remove** button. Swipe-to-remove may be added as a shortcut only because the button exists. Footer: "Using 24 MB on this phone."

| State | What the user sees | Copy |
|---|---|---|
| Default | Rows open the saved copy. Remove button per row (44 pt). Storage line. | none |
| Empty | Message and one action | "No saved items yet. Browse the library." Action: **Browse the library**. |
| Loading | 3 skeleton rows (reading local storage, usually under 300 ms) | none |
| Error | Message, action | "We couldn't read your saved items. Try again." If it repeats: "Close and reopen the app." |
| Item evicted by the phone | Row replaced by notice | "This item was cleared by your phone to free up space. Save it again when you're online." Actions: **Open page** (when online), **Remove**. |
| Offline | This is the main offline screen. No banner needed beyond the global one; everything shown opens. | none |
| Safari-in-browser (not installed) with items | Card above the list | "Install the app so your phone keeps saved items longer." Button **Show me how**. |
| Remove (dialog) | Title "Remove from this phone?" Body "You can save it again when you're online." Buttons **Cancel** (initial focus) and **Remove**. After: row leaves, focus moves to the next row or the heading. | status: "Removed" |

Notes
- Focus order: skip link, `h1`, install card, rows (title link then Remove, per row), storage line, Help, tab bar.
- Live regions: "Removed" polite.
- Reduce Motion: row removal is instant.

### S8 Account (tab Account)

Large title "Account". Sections (`h2`): **Install**, **Saved on this phone**, **Notifications** (hidden until web push ships), **Help**, **Sign out**.

| State | What the user sees | Copy |
|---|---|---|
| Default: Android or desktop Chrome | Install section with button **Install app** (our own button; calls the stored `beforeinstallprompt`). | "Install The Solo Journal to open it from your Home screen, even offline." |
| Default: iPhone, not installed | Button **Show me how** opens a sheet with 3 numbered steps and an illustration for each (alt text given). Not Safari on iOS before 16.4: first step is "Open this page in Safari." | Sheet title "Add to Home Screen". Intro: "Add The Solo Journal to your Home Screen: tap Share, then Add to Home Screen." Steps: "1. Tap Share in your browser's toolbar." "2. Tap Add to Home Screen." "3. Tap Add." Footer: "On iOS 26, leave Open as Web App switched on." Button **Done**. Illustrations are labelled "Illustration". |
| Default: other browsers (no prompt event) | Text steps | "Open your browser menu, then choose Install app or Add to Home screen." |
| Installed (standalone) | Status line, no button | "The Solo Journal is installed on this device." |
| Empty: no saved items | Storage section | "Nothing saved on this phone yet." |
| Default: has saved items | Count and size, button **Remove all saved items** | "3 items, 24 MB" |
| Remove all (dialog) | Title "Remove all saved items?" Body "They'll be removed from this phone. You can save them again when you're online." **Cancel** (initial), **Remove all** | Status: "All saved items removed" |
| Sign out (dialog) | Title "Sign out?" Body "Saved items will be removed from this phone. You can save them again after you sign in." **Cancel** (initial), **Sign out** | Needed because sign out clears private caches (`docs/03`, `docs/05`). |
| Loading | Sign out: button "Signing out…", disabled. Install and storage sections render immediately. | status "Signing out" |
| Error: sign out | Alert in the dialog, dialog stays open | "We couldn't sign you out. Try again." |
| Error: install | Inline | "We couldn't start the install. Try the steps for your browser instead." |
| Offline | Banner. Install and storage work. Sign out is `aria-disabled` with note. | "Connect to sign out, so your session is closed properly." |
| After sign out | Login with the notice from S1 | "You've signed out." |

Notes
- Focus order: skip link, `h1`, Install (button or steps), Saved on this phone, Help, Sign out, tab bar. The iPhone sheet traps focus, starts on its title, ends on **Done**, and returns focus to **Show me how**.
- Live regions: install result, "Removed", "Signing out" polite; errors assertive.
- Reduce Motion: sheet fades. Illustrations are static.
- Push permission, when built, is requested only after the client taps **Notify me about new resources** (never on load).

### S9 Offline page (`/offline`, precached, no private content)

Shown when a page isn't in the cache and the network fails. Tab bar present (Saved and Account work offline).

| State | What the user sees | Copy |
|---|---|---|
| Default | `h1`, one line, primary **Open saved items**, secondary **Try again** | `h1` "You're offline". Body "This page needs a connection. Saved items are still available." |
| Item-specific | When arriving from a tapped item, its title is named | "“Raise your prices” isn't saved on your phone." plus the default body. |
| Empty (nothing saved) | Primary action removed | "You haven't saved anything yet. When you're online, tap Save for offline on anything you want to read later." Action: **Try again**. |
| Loading | **Try again** shows "Checking…" | none |
| Still offline | Inline status | "Still offline. Check your connection and try again." |
| Back online | Status, no automatic reload | "You're back online." Button changes to **Reload this page**. |
| Error | n/a: the page is precached and static, so it has no network error state. If the cache itself is missing the browser's own error shows, which we can't style. | none |

Notes
- Focus order: skip link, `h1`, Open saved items, Try again, tab bar. Live regions: status polite. Reduce Motion: no illustration animation.

### S10 Console: agents and proposals (owner only, tab Console)

Large title "Console". Segmented control: **Agents** | **Proposals** (with the pending count in text, "Proposals (2)"). Client session sees the "Owner only" state. The Console is never cached (network only, `docs/02`).

**Agents list.** A filter field "Find an agent". Rows (whole row is the link, at least 72 pt): first name as the row heading, role id in small text, model chip with text ("Sonnet 5.5"), one-line personality.

| State | What the owner sees | Copy |
|---|---|---|
| Default (Agents) | 17 rows, alphabetical by first name. Example row: "Wren", `ux-designer-apple-hig`, "Sonnet 5.5", "Curious, warm and user-first." | Row VoiceOver label: "Wren, UX designer, Sonnet 5.5. Curious, warm and user-first. Opens chat." |
| Empty: no agents | Message | "No agents found. Agents are read from the repository when the site is built." |
| Empty: filter has no match | Message | "No agents match "xyz". Clear the search." Action: **Clear search**. |
| Loading | Skeleton rows | none |
| Error | Message and action | "We couldn't load the agents. Try again." |
| Offline | Banner replaces content | "You're offline. The Console needs a connection." Action: **Try again**. |
| Session expired | Sign-in sheet (owner view) | see 2.2 |
| Owner only (client session) | Full-page message, no data requested | `h1` "Owner only". Body "This area is for the owner." Action: **Back to Home**. |

**Proposals list.** Rows: title, agent first name, "3 files", status chip with text (Pending, Published, Rejected, Out of date), time.

| State | What the owner sees | Copy |
|---|---|---|
| Default | Pending first, then the rest by date. Tap opens S12. | none |
| Empty | Message | "No proposals yet. When an agent suggests a change, it shows up here." Action: **Choose an agent** (switches to Agents). |
| Loading, Error, Offline | As Agents | Error: "We couldn't load proposals. Try again." |

Notes
- Focus order: skip link, `h1`, segmented control, filter field, rows, tab bar. Segmented control is a radio group.
- Live regions: list count polite after filtering ("3 agents").
- Reduce Motion: switching segments is instant.
- Open: the first name and one-line personality are not fields in `/api/agents` today (see open questions).

### S11 Console: chat (`/console/chat/:agentId`)

Navigation bar: Back ("Agents"), title = agent first name, subtitle = model. Message log, then composer (multi-line field labelled "Message to Wren", **Send**). The tab bar stays visible; the composer sits above it and rises with the keyboard (visual viewport), never hidden by it. Replies render as text or sanitised Markdown, never raw HTML.

| State | What the owner sees | Copy |
|---|---|---|
| Empty (new chat) | Intro card, composer focused only if the owner taps it | "Start a conversation with Wren. Agents can suggest changes, but nothing is published until you approve." |
| Default | Alternating messages with sender label and time. Agent messages left, owner right; sender is also in text for screen readers. | none |
| Loading history | Skeleton bubbles | none |
| Sending | Owner message appears at once; **Send** swaps to **Stop** | status "Sent" |
| Thinking | Agent bubble with "…" | "Wren is thinking…" |
| Streaming | Text grows in the agent bubble (`aria-busy="true"` until done). **Stop** button (44 pt, label "Stop reply"). If the owner has scrolled up, a **New messages below** button appears instead of auto-scroll. | status "Wren is replying" |
| Stopped | Partial text kept, marker | "Stopped." Composer ready. |
| Tool step | Status line | "Wren is drafting a proposal…" |
| Proposal card | Appears in the log when `propose_change` is stored | Title, "Wren · 1 file", status chip "Pending", risk badge text "Touches files outside src/content" if any. Primary **Review changes**. Card heading "Add raise-your-prices article". |
| Proposal blocked | Status line under the card spot | "Wren's change was blocked because it touches a protected file. Wren can try again." |
| Continue marker (stream nears 55 s) | Message ends, button | "Wren has more to say." Button **Continue**. |
| Error: stream broke | Alert in the log, kept text above | "The reply stopped early. What came through is above. Try again." Action: **Try again** (resends the last message). |
| Error: Claude busy (529) | Alert | "Claude is busy right now. Try again in a minute." |
| Error: rate-limited (429) | Alert | "Too many messages. Try again in about a minute." |
| Error: daily limit | Alert, composer disabled | "You've reached today's message limit. It resets tomorrow." |
| Error: spend limit | Alert, composer disabled | "The monthly Claude spend limit is reached. Chat is paused until it resets." |
| Error: too long | Counter from 7,500 characters, **Send** `aria-disabled` over 8,000 | "7,650 of 8,000". Error: "Messages can be up to 8,000 characters. Shorten yours to send." |
| Offline | Banner; composer disabled; earlier messages in memory stay readable | "You're offline. The Console needs a connection to chat." |
| Session expired | Sign-in sheet; draft kept; **Send** retries after sign-in | see 2.2 |

Notes
- Focus order: skip link, Back, title, message log (one stop, scrollable), proposal card buttons in log order, composer, Send or Stop, tab bar. After Send, focus stays in the composer. After Stop, focus returns to the composer. Pressing Escape while streaming does not stop it (Stop is explicit).
- Live regions: log is `role="log"` with `aria-live="polite"`; the streaming message uses `aria-busy="true"` so the reader announces it once complete rather than token by token (accessibility-specialist to confirm with VoiceOver). A separate polite status announces "Wren is thinking", "Wren is replying", "Reply complete". Errors use `role="alert"`.
- Reduce Motion: "…" is static text; no typing animation; chunks append without animation; scroll jumps are instant.
- Targets: Send, Stop, Review changes, Continue, Try again are all 44 pt or more.
- Keyboard: Send is Cmd or Ctrl + Enter on desktop; Enter adds a new line.

### S12 Console: review proposal (`/console/proposals/:id`)

Back to the chat or list, `h1` = proposal title, summary paragraph, then one section per file, all **expanded by default** (collapse is optional). The actions sit at the **end of the content** (not a sticky bar) so they never cover a focused diff line.

Per file: `h2` path, action chip (Create, Update, Delete), "+12 −3", flags as text ("Outside src/content", "New external link", "Contains a script tag"), then the diff in a focusable, labelled scroll region. Lines start with "+", "−" or two spaces, plus a colour and line number, so colour is never the only cue. Files outside `src/content/` are listed first.

Approve gate: a checkbox "I've read all 3 file changes" enables **Approve and publish**. The disabled button uses `aria-disabled` and helper text linked with `aria-describedby`: "Tick the box above to approve." (This replaces the example's "open every file once" rule because files start expanded; see open questions.)

| State | What the owner sees | Copy |
|---|---|---|
| Default (pending) | Title, summary, risk banner if flagged, file sections, checkbox, **Reject** (secondary) and **Approve and publish** (primary). | Risk banner: "1 file is outside src/content. Check it carefully." |
| Empty: no file changes | Message, only Reject | "This proposal has no file changes. Nothing to publish." |
| Loading | Skeleton file headers and diff lines | status "Loading changes" |
| Error: load | Message and action | "We couldn't load the current version of 2 files. Nothing was changed. Try again." |
| Offline | Banner; Approve and Reject `aria-disabled` | "You're offline. Reviewing needs a connection." |
| Approve (dialog) | Modal, `Cancel` has initial focus | Title "Publish this change?" Body "This commits 1 file to the main branch. Netlify will deploy it to clients in about a minute." Buttons **Cancel**, **Publish**. For N files: "This commits 3 files…". |
| Publishing | Dialog closed, Approve shows "Publishing…", disabled; form `aria-busy` | status "Publishing…" |
| Published | Success banner receives focus; Approve and Reject removed | "Published. Commit a1b2c3d. Live in about a minute." Links **View on GitHub** (new tab, named "opens in a new tab") and **Back to chat**. |
| Reject (dialog) | Title "Reject this proposal?" Body "The agent's changes are discarded. Nothing is published." **Cancel** (initial), **Reject** | After: banner "Rejected. Nothing was published." and link **Back to chat**. Status chip "Rejected". |
| Rejected (opened later) | Read-only diff, banner | "This proposal was rejected. Nothing was published." |
| Stale (main moved, or ref update refused) | Banner at top; Approve disabled; diff still readable | "The site changed since this proposal was made. Ask the agent to update it." Button **Ask agent to refresh** (opens the chat with the draft "The site changed after you made this proposal. Please update it against the latest version." The owner presses Send; nothing is sent automatically.) |
| Protected file (allow-list) | Banner; Approve disabled | "This change touches a protected file (netlify/…), so it can't be approved here." Link **Use the pull-request route**. |
| Already approved (double tap, second tab) | Banner with status from server | "This proposal was already published." (or "is being published right now.") |
| Outcome unknown (connection dropped during approve) | Screen reloads the server status before showing buttons | "Checking whether this was published…" then the real state above. |
| Error: GitHub or network | Alert; buttons re-enabled | "GitHub didn't respond. Nothing was published. Try again in a minute." Action: **Try again**. |
| Error: app rate limit | Alert | "Too many requests. Try again in a minute." |
| Session expired | Sign-in sheet; checkbox state kept; returns to this screen | see 2.2 |

Notes
- Focus order: skip link, Back, `h1`, summary, risk banner, each file (heading, collapse button, diff region), checkbox, Reject, Approve and publish, tab bar. Scroll padding keeps the focused item clear of the tab bar. Dialog focus returns to the button that opened it, or to the success banner after publishing.
- Live regions: "Publishing…" polite; Published and errors in `role="status"` and `role="alert"` respectively. Diff is plain text readable in order ("plus", "minus" are in the accessible name of each line group, not every line).
- Reduce Motion: collapse and expand are instant; dialog fades; no confetti or success animation.
- Targets: checkbox row, both action buttons, and every file collapse button are 44 pt or more, with 8 pt between Reject and Approve.

### S13 Approve dialog (summary of the shared dialog rules)

Modal dialog (APG modal pattern): `role="dialog"`, `aria-labelledby` the title, `aria-describedby` the body, focus trapped, Escape equals Cancel, background inert. **Cancel** is first in the DOM and has initial focus; **Publish** is the confirm. Cancel is never destructive-styled. Optional extra step (password or TOTP on Approve) is an open question.

## 4. Flows (numbered, with unhappy paths)

| # | Flow | Steps | Unhappy paths |
|---|---|---|---|
| F1 | First login | 1. Client gets code from the owner. 2. S1 enter code, **Sign in**. 3. Home with New this month (no tour). 4. After the first item is read, install hint appears. | Wrong code, rate-limited, lockout, offline, server error (S1). |
| F2 | Install | 1. Android: Account, **Install app**, system prompt, app opens at `/?source=pwa`. 2. iPhone: Account, **Show me how**, follow 3 steps, open from Home Screen. | No prompt event: text steps. Already installed: status line. Offline: install steps still work. |
| F3 | Read | 1. Home. 2. Tap an item (S4). 3. **Save for offline**. 4. **Next up**. | Offline not cached (S9 variant), save failure, no space, session expired (sheet, then retry). |
| F4 | Download | 1. Library, filter Downloads. 2. S6 (type and size shown). 3. **Download**. 4. File opens or saves. 5. **Keep offline** (optional). | Download fails, offline, no space, session expired. |
| F5 | Training | 1. Home, **Continue**. 2. S5b lesson. 3. **Mark lesson as done**. 4. **Next lesson** or completion message. | Video fails (transcript), offline lesson not saved, empty training. |
| F6 | Owner chat | 1. Console tab, pick agent. 2. S11 send message. 3. "Thinking…", streaming, **Stop** optional. 4. Proposal card appears. | Stream broke, 429, 529, daily or spend limit, too long, offline, session expired (12 h), blocked proposal. |
| F7 | Approve | 1. Proposal card, **Review changes**. 2. S12 read all files, tick the box. 3. **Approve and publish**. 4. Dialog, **Publish**. 5. "Publishing…". 6. "Published. Commit a1b2c3d. Live in about a minute." | Stale, protected file, GitHub error, already approved, outcome unknown, rejected, expired session. |
| F8 | Sign out | 1. Account, **Sign out**. 2. Dialog warns saved items will be removed. 3. Login with "You've signed out." | Offline (disabled with note), error. |

## 5. Handoff checklist (for Sable and the frontend-engineer)

| Item | Where |
|---|---|
| Mobile (375 px) and desktop (768 px sidebar), light and dark for each screen | Sable to produce; states above are the content of each frame |
| Tokens only, no raw values | Sable |
| Components needed | Tab bar and sidebar, large-title nav bar, segmented control, menu sheet, row, skeleton, banner, status chip, button set, dialog, sheet, diff block, message bubble, proposal card |
| Live region plan | One polite `role="status"` and one assertive `role="alert"` in the app shell, plus per-screen regions named above |
| Buildability check | frontend-engineer to confirm before work starts |

## 6. Open questions

| # | Question | For |
|---|---|---|
| 1 | Training progress and "Continue your training" are device-only in v1, so they don't follow a client to a new phone. Is that acceptable, or do we add a per-client store in Blobs (needs a decision record)? | owner, software-architect |
| 2 | Video is not saved offline in v1 (size, Safari storage). Confirm. | owner, pwa-mobile-expert |
| 3 | Signing out clears saved items (private caches must clear). Confirm this wording is acceptable, and whether offline sign-out should queue instead of being disabled. | owner, security-expert, pwa-mobile-expert |
| 4 | Approve gate: this doc uses an "I've read all N file changes" checkbox with files expanded by default, replacing the example's "open every file once". OK? Optional password or TOTP on Approve? | owner, security-expert |
| 5 | `/api/agents` returns name, model, description and excerpt. The list needs a first name ("Wren") and a one-line personality. Parse them from the "Your name and personality" section at build time, or add front-matter fields? | agent-console-engineer, agent-smith |
| 6 | Where does "Use the pull-request route" and "Help" link to, and what contact does the lockout copy name? | owner, content-editor |
| 7 | Pillar and type labels in section 1 are proposals. Confirm against `content-modeling` slugs. | content-strategist, content-editor |
| 8 | Notifications section stays hidden until web push is built. Is push in v1? | owner |
| 9 | Deploy notice says "about a minute". No live deploy status is planned (would need the Netlify API). Acceptable? | owner, netlify-engineer |
| 10 | Client login option (access code vs Netlify Identity) still undecided; S1 and the lockout copy assume access code. | owner |
