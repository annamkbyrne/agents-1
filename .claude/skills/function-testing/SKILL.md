---
name: function-testing
description: "Test Netlify Function handlers with test requests and mocked APIs. Use when adding or changing a function."
user-invocable: false
---

# Function testing

- Import the default export and call it: `await handler(new Request(url, init), fakeContext)`.
- Fake context: `ip`, `requestId`, `cookies` (Map-backed), `waitUntil`.
- Use a Blobs test double (in-memory store with etag behaviour) or the Netlify Blobs local sandbox.
- Mock Claude and GitHub with fixtures (see `api-mocking`).
- Assert status, JSON shape, headers (no secrets, correct cookies), and side effects in Blobs.
- Check the 401/403/429 paths for every endpoint.

---
Owner: `qa-engineer`. Catalogue: `docs/expert-roster.md`.
