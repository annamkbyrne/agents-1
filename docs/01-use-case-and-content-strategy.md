# 1. Use case and content strategy

## The use case

**The Solo Journal** is a private resource library for the owner's VIP retainer clients: solo business owners (solopreneurs). Clients open it like an app on their phone and get:

- **Blog posts and articles**: short, practical reads.
- **Trainings**: step-by-step lessons, optionally with video, worksheets and a checklist.
- **Downloads**: templates, swipe files, checklists, planners (PDF, DOCX, XLSX, Canva links).

Everything in it is **exclusive to retainer clients**. That exclusivity is the point: it makes the retainer worth more than the hours it buys and gives clients a reason to stay.

### Why it matters to the owner

- **Retention.** Vendor guidance on agency retention recommends rewarding long-term clients with exclusive content ([Vendasta](https://www.vendasta.com/blog/client-retention-strategies/)). We found no rigorous study that measures how much a content library improves retention, so treat this as a sound but unproven bet, and measure it (see "Measuring results").
- **Leverage.** One article or template serves every client. It answers repeat questions once, instead of in each call.
- **Margin risk.** A library is extra work on top of the retainer. Plan a sustainable publishing pace (for example, two posts and one download a month) rather than promising "unlimited".

## Who the clients are (evidence)

| Fact | Number | Source |
|---|---|---|
| US businesses with no paid employees (2022) | 29.8 million, about $1.7 trillion in receipts | [US Census Bureau](https://www.census.gov/library/stories/2025/05/small-business-week.html) |
| Largest solo sector | Professional, scientific and technical services: 4.0 million | [US Census Bureau](https://www.census.gov/library/stories/2025/05/smallest-businesses.html) |
| Share owned by women | 42.7% (about 12.7 million) | [US Census Bureau](https://www.census.gov/newsroom/press-releases/2025/nonemployer-business-characteristics.html) |
| Solopreneurs profitable in year one | 77%, versus 54% of employers | [Gusto, 2025 New Business Formation](https://gusto.com/resources/gusto-insights/new-business-formation-solopreneurs-2025) |
| Solopreneurs who say cash flow is an ongoing challenge | about one third | [Gusto](https://gusto.com/resources/gusto-insights/new-business-formation-solopreneurs-2025) |
| Solopreneurs who plan to hire but haven't | about 25% | [Gusto](https://gusto.com/resources/gusto-insights/new-business-formation-solopreneurs-2025) |
| Solopreneurs who paid at least one contractor in 2025 | 43.5% | [Gusto](https://gusto.com/resources/gusto-insights/72b-solopreneur-economy-2026) |
| Solopreneur earnings by year five | 25% more than similarly skilled employees | [Gusto](https://gusto.com/resources/gusto-insights/solopreneurship-viability) |

Many "solopreneur statistics" pages online are aggregators without primary sources. Use the Census Bureau and named surveys (Gusto, Carta, Simply Business) and avoid the rest.

## How to "10x your solo business": content pillars

These pillars map the clients' known pain points to content. They are the "fields" the library covers. Each pillar should have at least one training, a set of articles and one flagship download.

| Pillar | Why (evidence or reasoning) | Example resources |
|---|---|---|
| **1. Offer and pricing** | Solo businesses are often profitable early (Gusto, 77%), so the next step is raising revenue per client, not just finding more clients. | Pricing calculator (XLSX), "package your service" worksheet, value-based pricing training |
| **2. Marketing and content** | Core to the owner's expertise and the most common request from retainer clients. | 30-day content calendar, hook and headline swipe file, email welcome-sequence template |
| **3. Sales and client experience** | A good client experience drives referrals and repeat work, which matters most when there's no sales team. | Discovery-call script, proposal template, onboarding checklist |
| **4. Cash flow and finance** | About one third of solopreneurs name cash flow as an ongoing challenge (Gusto). | 13-week cash-flow sheet, invoicing and late-payment templates, tax-set-aside guide |
| **5. Systems and time** | Time management is a top challenge in professional services (Gusto). One person does every job. | Weekly CEO-day planner, SOP template, tool-stack checklist |
| **6. Growing beyond solo** | 43.5% already pay contractors and 25% plan to hire (Gusto). | Contractor brief template, "first hire" readiness checklist, delegation map |
| **7. AI and automation** | Gusto's 2026 report focuses on how AI is reshaping who starts businesses ([Gusto 2026](https://gusto.com/resources/gusto-insights/new-business-formation-2026)). AI tools let one person do more. | Prompt library for marketing tasks, "automate your inbox" training, AI-policy template for client work |

"10x" is a goal, not a promise. The content should help a client make one change at a time (one price rise, one new system, one automation) and track the result.

## Content model (for the build team)

Each item is a Markdown file with front matter. Suggested fields:

```yaml
---
title: "Raise your prices without losing clients"
type: article          # article | training | download
pillar: offer-pricing  # one of the seven pillar slugs above
summary: "A 5-step script for your next price rise."
published: 2026-12-01
updated: 2026-12-01
reading_minutes: 6     # articles
lessons: []            # trainings: ordered list of lesson slugs
file: /downloads/pricing-calculator.xlsx   # downloads
file_size_kb: 48
tags: [pricing, scripts]
---
```

Suggested folders: `src/content/articles/`, `src/content/trainings/`, `src/content/downloads/`, with the actual private files kept out of the public folder (see file 3).

## App features that serve this use case

- Home: "New this month", "Continue your training", and pillar shortcuts.
- Library: filter by pillar and type; search (built at build time as a JSON index, so no search API is needed).
- Offline reading: saved articles and downloaded files available without signal (see file 2).
- Optional later: web push for "new resource" alerts. On iPhone this only works once the app is on the Home Screen (see file 2).

## Measuring results

Without collecting personal data, track: number of active clients per month, most-read items and most-downloaded files (counted in a Netlify Function and stored in Netlify Blobs), and client retention compared with before launch. Ask clients once a quarter which resource helped most.

## Sources

- US Census Bureau: [Small Business Week resources](https://www.census.gov/library/stories/2025/05/small-business-week.html), [Self-employment by sector and state](https://www.census.gov/library/stories/2025/05/smallest-businesses.html), [Nonemployer business characteristics](https://www.census.gov/newsroom/press-releases/2025/nonemployer-business-characteristics.html)
- Gusto: [Behind the boom in solopreneurship](https://gusto.com/resources/gusto-insights/new-business-formation-solopreneurs-2025), [Solopreneurs thrive](https://gusto.com/resources/gusto-insights/solopreneurship-viability), [Not so solo](https://gusto.com/resources/gusto-insights/72b-solopreneur-economy-2026), [2026 New Business Formation](https://gusto.com/resources/gusto-insights/new-business-formation-2026)
- Vendasta: [Client retention strategies](https://www.vendasta.com/blog/client-retention-strategies/) (vendor advice, not a study)
