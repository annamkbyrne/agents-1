# Astro: content collections and static pages

Source: https://docs.astro.build/en/guides/content-collections/ (read November 2026; Astro 7.x)

## Define collections: `src/content.config.ts`
(Note: the config file is `src/content.config.ts`, not the older `src/content/config.ts`.)
```ts
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/data/blog" }),
  schema: z.object({ title: z.string() /* … */ }),
});

export const collections = { blog };
```
- "If any file violates its collection schema, Astro will provide a helpful error." Invalid front matter stops the build.

## Query
```ts
import { getCollection, getEntry, render } from 'astro:content';
const allBlogPosts = await getCollection('blog');
const entry = await getEntry('blog', 'post-1');
if (!entry) throw new Error('Entry not found');
const { Content } = await render(entry);
```

## Generate a page per entry (static output)
```astro
---
import { getCollection, render } from 'astro:content';
export async function getStaticPaths() {
  const posts = await getCollection('blog');
  return posts.map(post => ({ params: { id: post.id }, props: { post } }));
}
const { post } = Astro.props;
const { Content } = await render(post);
---
<article><h1>{post.data.title}</h1><Content /></article>
```

## Project mapping
| Collection | `base` | Route |
|---|---|---|
| `articles` | `./src/content/articles` | `/library/articles/[id]` |
| `trainings` | `./src/content/trainings` | `/library/trainings/[id]` |
| `downloads` | `./src/content/downloads` | `/library/downloads/[id]` |

Schema fields come from `docs/01-use-case-and-content-strategy.md`; see `examples/content.config.ts` and its tested schema in `examples/content-schema.mjs`.

## Testing logic (Vitest)
Source: https://vitest.dev/guide/
- `npm install -D vitest`; requires **Node ≥ 22.12** and Vite ≥ 6.4.
- Test files contain `.test.` or `.spec.`; `vitest run` runs once (CI).
```js
import { expect, test } from 'vitest'
test('adds 1 + 2 to equal 3', () => { expect(sum(1, 2)).toBe(3) })
```
