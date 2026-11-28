# Example: plan for "Let clients save articles for offline reading"

Goal: a VIP client taps **Save for offline** on an article and can read it with no signal.

## Wave 1 (parallel: no dependencies)
| Task | Owner | Output | Done when |
|---|---|---|---|
| T1 Flow + states for Save, Saved list, offline banner | `ux-designer-apple-hig` | `docs/design/save-offline.md` | All states incl. storage-full and offline specified |
| T2 Storage approach and limits (Cache API vs IndexedDB, iOS quota) | `pwa-mobile-expert` | short note in Handoff | Cites web.dev storage limits |
| T3 Content check: which items can be saved (downloads too?) | `content-strategist` | rule in Handoff | Owner question listed if unclear |

## Wave 2 (needs T1, T2)
| T4 Visual design of Save button and Saved tab | `ui-designer-apple-liquid-glass` | spec + tokens | Contrast and 44 px targets checked |
| T5 Design note: routes, cache names, logout clearing | `software-architect` | `docs/design/save-offline-arch.md` | Lists cache keys and never-cache routes |

## Wave 3 (parallel, needs T4, T5)
| T6 Save button + Saved page | `frontend-engineer` |
| T7 Service worker changes + `navigator.storage.persist()` | `pwa-mobile-expert` |

## Wave 4 (parallel review of T6 + T7)
| T8 Tests: offline reload, logout clears caches | `qa-engineer` |
| T9 Keyboard, VoiceOver, live region for "Saved" | `accessibility-specialist` |
| T10 Diff review | `code-reviewer` |

## Wave 5
| T11 Update `docs/02-pwa-installability.md` and owner guide | `technical-writer` |

Then: present to the owner for approval. No agent commits.

Why this shape: design and research questions don't depend on each other, so they go out together in one message; builders start only when design and architecture are settled; three reviewers check the same change at once.
