# Vitest reference notes

Sources (read November 2026):
- Getting started: https://vitest.dev/guide/
- Mocking: https://vitest.dev/guide/mocking

- Install: `npm install -D vitest`. Requires **Vite ≥ 6.4.0 and Node ≥ 22.12.0**.
- "By default, tests must contain `.test.` or `.spec.` in their file name."
- `vitest` watches; **`vitest run`** runs once (use in CI).
- Reads `vite.config.*` or a dedicated `vitest.config.*`.

```js
import { expect, test } from 'vitest'
import { sum } from './sum.js'
test('adds 1 + 2 to equal 3', () => { expect(sum(1, 2)).toBe(3) })
```

Mocking:
```ts
vi.mock('./example.js', () => ({ method: vi.fn() }))          // replace a module
vi.spyOn(exports, 'method').mockImplementation(() => {})       // spy on an export
vi.stubGlobal('__VERSION__', '1.0.0')                          // stub a global (e.g. fetch)
```
Prefer injecting `fetch` into our API clients over stubbing globals; it keeps tests explicit.

Our examples use Node's built-in `node:test` runner so they run with zero installs. The assertions translate 1:1 to Vitest (`assert.equal` → `expect().toBe`).
