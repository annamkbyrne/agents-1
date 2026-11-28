# Example review: proposal `prop_a21d` (approve)

**Change:** `src/content/articles/raise-your-prices.md` (new) and `src/pages/library/index.astro` (adds the card).

**Verdict: approve.** It definitely improves the library and follows the content schema.

- Correctness: front matter passes the schema (`pillar: offer-pricing`, summary 117 chars, `reading_minutes: 6`).
- Security: content paths only; no scripts, no external URLs except one Gusto source link. ✔
- Accessibility: the new card is a real `<a>` with the article title as its text; heading order intact. ✔
- **Nit:** "5-step" vs "five-step": the style guide spells out numbers under 10.
- **Nit:** consider linking the Pricing calculator by title instead of "here".
