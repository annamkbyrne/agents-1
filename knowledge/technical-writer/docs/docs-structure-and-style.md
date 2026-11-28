# Documentation structure and style

Sources (read November 2026):
- Diátaxis, Start here: https://diataxis.fr/start-here/
- Google developer documentation style guide, Highlights: https://developers.google.com/style/highlights
- Google Engineering Practices (docs travel with code): https://google.github.io/eng-practices/review/reviewer/looking-for.html

## Four kinds of documentation (Diátaxis)
| Kind | What it is (Diátaxis) | Serves | In this repo |
|---|---|---|---|
| Tutorial | "A tutorial is a lesson, that takes a student by the hand through a learning experience." | Action + study | Owner onboarding ("Your first approval") |
| How-to guide | "Addresses a real-world goal or problem, by providing practical directions." | Action + work | Runbooks: rotate token, roll back, add a client |
| Reference | "The technical description, facts … accurate, complete, reliable information, free of distraction and interpretation." | Cognition + work | `docs/03`, `docs/04` tables, `knowledge/*/docs` |
| Explanation | "Context and background … the need to understand and put things in a bigger picture." | Cognition + study | `docs/01`, ADRs |

"Tutorials and how-to guides are concerned with what the user does (action)"; "reference and explanation are about what the user knows (cognition)". Keep each page to one kind.

## Style (Google highlights)
- Second person, active voice, present tense; conditions before instructions.
- Sentence-case headings; numbered lists for steps; bullets otherwise; serial comma.
- Descriptive link text (never "click here"); alt text on images; code in code font; UI labels in **bold**.
- Unambiguous dates.

## Docs travel with code
"If a CL changes how users build, test, interact with, or release code, check to see that it also updates associated documentation." → Docs update in the same change.

## Source discipline
Every limit, version or API detail links its official source and the month it was read. When a fact can't be verified, say so in the text.
