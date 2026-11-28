import { test } from "node:test";
import assert from "node:assert/strict";
import { approveProposal } from "./approve-commit.mjs";
import { memoryStore } from "./memory-blobs.mjs";

// Fake GitHub with a single branch. Records every call.
function fakeGitHub({ head = "c0", refUpdateStatus = 200 } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const path = url.replace("https://api.github.com", "");
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method, path, body, headers: init.headers });
    const ok = (json, status = 200) => new Response(JSON.stringify(json), { status });
    if (init.method === "GET" && path.endsWith("/git/ref/heads/main")) return ok({ ref: "refs/heads/main", object: { sha: head, type: "commit" } });
    if (init.method === "GET" && path.includes("/git/commits/")) return ok({ sha: head, tree: { sha: "t0" } });
    if (init.method === "POST" && path.endsWith("/git/trees")) return ok({ sha: "t1" }, 201);
    if (init.method === "POST" && path.endsWith("/git/commits")) return ok({ sha: "c1" }, 201);
    if (init.method === "PATCH" && path.endsWith("/git/refs/heads/main"))
      return refUpdateStatus === 200 ? ok({ object: { sha: body.sha } }) : ok({ message: "Update is not a fast forward" }, refUpdateStatus);
    return ok({ message: "Not Found" }, 404);
  };
  return { fetch, calls };
}

async function seed(store, overrides = {}) {
  const p = { id: "prop_1", status: "pending", agentId: "content-editor", baseSha: "c0", title: "Add article", summary: "New",
    files: [{ path: "src/content/articles/raise-your-prices.md", action: "create", content: "# Raise your prices" },
            { path: "src/content/articles/old-post.md", action: "delete" }], ...overrides };
  await store.setJSON(p.id, p);
  return p;
}

const base = { token: "github_pat_test_123", repo: "annamkbyrne/agents-1" };

test("happy path: one atomic commit with base_tree and force:false", async () => {
  const store = memoryStore(); await seed(store);
  const { fetch, calls } = fakeGitHub();
  const out = await approveProposal({ ...base, fetch, proposals: store, id: "prop_1" });
  assert.deepEqual(out, { status: "committed", commitSha: "c1" });

  const tree = calls.find((c) => c.path.endsWith("/git/trees"));
  assert.equal(tree.body.base_tree, "t0");
  assert.deepEqual(tree.body.tree[1], { path: "src/content/articles/old-post.md", mode: "100644", type: "blob", sha: null });
  const commit = calls.find((c) => c.method === "POST" && c.path.endsWith("/git/commits"));
  assert.deepEqual(commit.body.parents, ["c0"]);
  assert.match(commit.body.message, /^agent\(content-editor\): Add article/);
  const patch = calls.find((c) => c.method === "PATCH");
  assert.equal(patch.body.force, false);
  assert.equal(calls[0].headers.authorization, "Bearer github_pat_test_123");
  assert.equal((await store.get("prop_1", { type: "json" })).status, "committed");
});

test("double click: two parallel approvals produce one commit", async () => {
  const store = memoryStore(); await seed(store);
  const { fetch, calls } = fakeGitHub();
  const [a, b] = await Promise.all([
    approveProposal({ ...base, fetch, proposals: store, id: "prop_1" }),
    approveProposal({ ...base, fetch, proposals: store, id: "prop_1" }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), ["already", "committed"]);
  assert.equal(calls.filter((c) => c.method === "PATCH").length, 1);
});

test("stale: main moved since the proposal, nothing is written", async () => {
  const store = memoryStore(); await seed(store);
  const { fetch, calls } = fakeGitHub({ head: "c9" });
  const out = await approveProposal({ ...base, fetch, proposals: store, id: "prop_1" });
  assert.equal(out.status, "stale");
  assert.equal(calls.some((c) => c.method !== "GET"), false);
});

test("stale: ref update rejected as non-fast-forward (422)", async () => {
  const store = memoryStore(); await seed(store);
  const { fetch } = fakeGitHub({ refUpdateStatus: 422 });
  assert.equal((await approveProposal({ ...base, fetch, proposals: store, id: "prop_1" })).status, "stale");
});

test("complete mediation: a tampered stored proposal is re-checked and rejected", async () => {
  const store = memoryStore(); await seed(store, { files: [{ path: ".github/workflows/x.yml", action: "create", content: "on: push" }] });
  const { fetch, calls } = fakeGitHub();
  const out = await approveProposal({ ...base, fetch, proposals: store, id: "prop_1" });
  assert.equal(out.status, "rejected");
  assert.equal(calls.length, 0);
});
