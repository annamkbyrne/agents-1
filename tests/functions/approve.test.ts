// ST-28, ST-30..ST-34: approve and commit. Under test: netlify/functions/_lib/proposals.ts, _lib/github.ts, _console/approve.ts via console-api.mts. Fake GitHub: tests/functions/_console-harness.ts
import { describe, expect, test, vi } from "vitest";
import { makeHandler } from "../../netlify/functions/console-api.mts";
import { asContext, BASE, ctxFor, get, makeWorld, post, seedProposal, sessionCookie, sha, assertNoSecrets, responseText, withOwnerPassword, type World } from "./_console-harness.ts";
import { authStats, recordLoginFailure, LOCK_THRESHOLD } from "../../netlify/functions/_lib/auth.ts";
import { APPROVING_STUCK_MS, LIST_LIMIT } from "../../netlify/functions/_lib/proposals.ts";

vi.mock("../../netlify/functions/_lib/agents.ts", async () => {
  const { FIXTURE_AGENTS } = await import("./_console-harness.ts");
  return {
    loadAgents: () => FIXTURE_AGENTS,
    getAgent: (id: string) => FIXTURE_AGENTS.find((a) => a.id === id) ?? null,
    publicView: (a: typeof FIXTURE_AGENTS) => a.map(({ system: _s, ...rest }) => rest),
  };
});

async function approve(w: World, id: string, confirmBaseSha = BASE) {
  const cookie = await sessionCookie(w, "owner");
  const password = await withOwnerPassword(w);
  return makeHandler(w.deps)(post(`/api/proposals/${id}/approve`, { confirmBaseSha, password }), asContext(ctxFor(cookie)));
}
const statusOf = async (w: World, id: string) => ((await w.deps.stores.proposals.get(id, { type: "json" })) as any).status;

describe("approve (netlify/functions/_lib/proposals.ts, _lib/github.ts)", () => {
  test("happy path: 200 committed with commit sha and url; audit records the owner", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    const res = await approve(w, p.id);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "committed", commitSha: sha("c"), commitUrl: expect.stringContaining(sha("c")) });
    const stored = (await w.deps.stores.proposals.get(p.id, { type: "json" })) as any;
    expect(stored).toMatchObject({ status: "committed", commitSha: sha("c") });
    expect(stored.audit.at(-1)).toMatchObject({ action: "approved", by: "owner" });
    const commit = w.calls.find((c) => c.method === "POST" && c.url.endsWith("/git/commits"))!;
    expect(commit.body.parents).toEqual([BASE]);
    expect(commit.body.message).toMatch(/^agent\(content-editor\): Add article\n\nNew article\n\nProposal: prop_1+\nApproved-by: owner$/);
  });

  test("ST-28 tree entries have mode 100644 and type blob; deletes have sha null", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    await approve(w, p.id);
    const tree = w.calls.find((c) => c.url.endsWith("/git/trees"))!;
    for (const e of tree.body.tree) expect(e).toMatchObject({ mode: "100644", type: "blob" });
    expect(tree.body.tree[1]).toEqual({ path: "src/content/articles/hello.md", mode: "100644", type: "blob", sha: null });
    expect(tree.body.tree[0]).toEqual({ path: "src/content/articles/raise-your-prices.md", mode: "100644", type: "blob", content: "# Raise your prices\n" });
  });

  test("ST-30 two parallel approves give one PATCH git/refs and one 409", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    const [a, b] = await Promise.all([approve(w, p.id), approve(w, p.id)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(w.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
    expect(w.calls.filter((c) => c.method === "POST" && c.url.endsWith("/git/commits"))).toHaveLength(1);
    const loser = a.status === 409 ? a : b;
    expect((await loser.json()).error.code).toBe("already_decided");
  });

  test("ST-31 head differs from baseSha: 409, status stale, no tree/commit/ref calls", async () => {
    const w = makeWorld({ repo: { head: sha("9") } });
    const p = await seedProposal(w);
    const res = await approve(w, p.id);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatchObject({ code: "stale", message: expect.stringMatching(/re-review/) });
    expect(await statusOf(w, p.id)).toBe("stale");
    expect(w.githubWrites()).toHaveLength(0);
    expect(w.calls.filter((c) => c.url.includes("/git/commits/"))).toHaveLength(0);
  });

  test("a confirmBaseSha that isn't the proposal's base is refused with no state change and no GitHub call", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    const res = await approve(w, p.id, sha("b"));
    expect(res.status).toBe(409);
    expect(await statusOf(w, p.id)).toBe("pending");
    expect(w.githubCalls()).toHaveLength(0);
  });

  test("ST-32 tree request includes base_tree equal to the head commit tree sha", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    await approve(w, p.id);
    const headCommit = w.calls.find((c) => c.method === "GET" && c.url.includes(`/git/commits/${BASE}`));
    expect(headCommit).toBeDefined();
    expect(w.calls.find((c) => c.url.endsWith("/git/trees"))!.body.base_tree).toBe(sha("e"));
  });

  test("ST-33 ref update body has force: false", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    await approve(w, p.id);
    const patch = w.calls.find((c) => c.method === "PATCH")!;
    expect(patch.body).toHaveProperty("force");
    expect(patch.body.force).toBe(false);
    expect(patch.body.sha).toBe(sha("c"));
  });

  test("ST-34 ref PATCH 422 gives 409 stale, no retry", async () => {
    const w = makeWorld({ repo: { refUpdateStatus: 422 } });
    const p = await seedProposal(w);
    const res = await approve(w, p.id);
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("stale");
    expect(await statusOf(w, p.id)).toBe("stale");
    expect(w.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
  });

  test.each(["committed", "rejected", "stale", "approving"])("ST-34 approving a %s proposal gives 409 with no GitHub calls", async (status) => {
    const w = makeWorld();
    const p = await seedProposal(w, { status });
    const res = await approve(w, p.id);
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("already_decided");
    expect(w.githubCalls()).toHaveLength(0);
    expect(await statusOf(w, p.id)).toBe(status);
  });

  test("tampered stored proposal (denied path) gives 400 rejected_paths, status rejected, zero GitHub calls", async () => {
    const w = makeWorld();
    const p = await seedProposal(w, { files: [{ path: ".github/workflows/x.yml", action: "create", content: "on: push" }] });
    const res = await approve(w, p.id);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("rejected_paths");
    expect(await statusOf(w, p.id)).toBe("rejected");
    expect(w.githubCalls()).toHaveLength(0);
  });

  test("tampered content (secret planted in Blobs) is re-checked on Approve", async () => {
    const w = makeWorld();
    const p = await seedProposal(w, { files: [{ path: "src/content/articles/a.md", action: "create", content: "sk-ant-api03-abcdefghijklmnop" }] });
    const res = await approve(w, p.id);
    expect(res.status).toBe(400);
    expect(w.githubCalls()).toHaveLength(0);
  });

  test("unexpected GitHub 500: 503 generic message, proposal back to pending, no upstream text or token leaked", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    const orig = w.deps.fetch;
    w.deps.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/git/trees") ? new Response('{"message":"boom github_pat_FAKE_0002"}', { status: 500 }) : orig(input, init)) as typeof fetch;
    const res = await approve(w, p.id);
    expect(res.status).toBe(503);
    const text = await responseText(res);
    assertNoSecrets([text]);
    expect(text).not.toContain("boom");
    const stored = (await w.deps.stores.proposals.get(p.id, { type: "json" })) as any;
    expect(stored.status).toBe("pending");
    expect(stored.lastError).toBe("GitHub 500");
  });

  test("no GITHUB_TOKEN (deploy preview): 503 and the proposal stays pending", async () => {
    const w = makeWorld({ env: { GITHUB_TOKEN: undefined } });
    const p = await seedProposal(w);
    const res = await approve(w, p.id);
    expect(res.status).toBe(503);
    expect(await statusOf(w, p.id)).toBe("pending");
  });

  test("bad bodies and ids: 400 for a malformed confirmBaseSha or extra fields; 404 for an unknown id", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    const cookie = await sessionCookie(w, "owner");
    const password = await withOwnerPassword(w);
    const h = makeHandler(w.deps);
    expect((await h(post(`/api/proposals/${p.id}/approve`, { confirmBaseSha: "main", password }), asContext(ctxFor(cookie)))).status).toBe(400);
    expect((await h(post(`/api/proposals/${p.id}/approve`, { confirmBaseSha: BASE, password, force: true }), asContext(ctxFor(cookie)))).status).toBe(400);
    expect((await h(post(`/api/proposals/prop_${"9".repeat(32)}/approve`, { confirmBaseSha: BASE, password }), asContext(ctxFor(cookie)))).status).toBe(404);
    expect(w.githubCalls()).toHaveLength(0);
  });

  test("reject: pending to rejected once; a second reject or a later approve gives 409", async () => {
    const w = makeWorld();
    const p = await seedProposal(w);
    const cookie = await sessionCookie(w, "owner");
    const h = makeHandler(w.deps);
    const r1 = await h(post(`/api/proposals/${p.id}/reject`, { reason: "Not now" }), asContext(ctxFor(cookie)));
    expect(r1.status).toBe(200);
    expect(await r1.json()).toMatchObject({ status: "rejected" });
    expect((await h(post(`/api/proposals/${p.id}/reject`, {}), asContext(ctxFor(cookie)))).status).toBe(409);
    expect((await approve(w, p.id)).status).toBe(409);
    expect(w.githubCalls()).toHaveLength(0);
  });
});

describe("Ward H2: owner password step-up on Approve (_console/approve.ts)", () => {
  const send = async (w: World, id: string, body: Record<string, unknown>, ip = "203.0.113.7") => {
    const cookie = await sessionCookie(w, "owner");
    const ctx = ctxFor(cookie); (ctx as any).ip = ip;
    return makeHandler(w.deps)(post(`/api/proposals/${id}/approve`, body), asContext(ctx));
  };

  test("a wrong password: 403 invalid_login, clear message, nothing published, proposal untouched, failure counted", async () => {
    const w = makeWorld();
    await withOwnerPassword(w);
    const p = await seedProposal(w);
    const res = await send(w, p.id, { confirmBaseSha: BASE, password: "not-the-password" });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toEqual({ code: "invalid_login", message: "That password didn't match. Nothing was published." });
    expect(w.githubCalls()).toHaveLength(0);
    expect(await statusOf(w, p.id)).toBe("pending");
    expect(w.stores.ratelimits.keys().some((k) => k.startsWith("login:"))).toBe(true);
  });

  test("a missing or empty password is a 400 with no scrypt and no GitHub call", async () => {
    const w = makeWorld();
    await withOwnerPassword(w);
    const p = await seedProposal(w);
    const before = authStats.scryptCalls;
    expect((await send(w, p.id, { confirmBaseSha: BASE })).status).toBe(400);
    expect((await send(w, p.id, { confirmBaseSha: BASE, password: "" })).status).toBe(400);
    expect(authStats.scryptCalls).toBe(before);
    expect(w.githubCalls()).toHaveLength(0);
  });

  test("shares the login lockout: after 5 failures from this IP even the right password gets 429, with no scrypt", async () => {
    const w = makeWorld();
    const password = await withOwnerPassword(w);
    const p = await seedProposal(w);
    for (let i = 0; i < LOCK_THRESHOLD - 1; i++) await recordLoginFailure(w.deps, "203.0.113.7"); // 4 failed logins
    expect((await send(w, p.id, { confirmBaseSha: BASE, password: "wrong" })).status).toBe(403); // the 5th, on Approve
    const before = authStats.scryptCalls;
    const locked = await send(w, p.id, { confirmBaseSha: BASE, password });
    expect(locked.status).toBe(429);
    expect(locked.headers.get("retry-after")).toMatch(/^\d+$/);
    expect((await locked.json()).error.code).toBe("locked");
    expect(authStats.scryptCalls).toBe(before);
    expect(w.githubCalls()).toHaveLength(0);
    // Another IP is not locked.
    expect((await send(w, p.id, { confirmBaseSha: BASE, password }, "198.51.100.9")).status).toBe(200);
  });

  test("no OWNER_PASSWORD_HASH configured: every password is refused", async () => {
    const w = makeWorld({ env: { OWNER_PASSWORD_HASH: undefined } });
    const p = await seedProposal(w);
    expect((await send(w, p.id, { confirmBaseSha: BASE, password: "owner-test-password" })).status).toBe(403);
    expect(w.githubCalls()).toHaveLength(0);
  });

  test("the password never appears in the response or the stored proposal", async () => {
    const w = makeWorld();
    const password = await withOwnerPassword(w);
    const p = await seedProposal(w);
    const text = await responseText(await send(w, p.id, { confirmBaseSha: BASE, password }));
    expect(text).not.toContain(password);
    expect(JSON.stringify(w.stores.proposals.dump())).not.toContain(password);
  });
});

describe("stuck approving recovery (_lib/proposals.ts recoverStuckApproving)", () => {
  const stuck = (w: World, over: Record<string, unknown> = {}) =>
    seedProposal(w, { status: "approving", approvingAt: w.deps.now() - APPROVING_STUCK_MS - 1, ...over });
  const view = async (w: World, id: string) =>
    (await (await makeHandler(w.deps)(get(`/api/proposals/${id}`), asContext(ctxFor(await sessionCookie(w, "owner"))))).json()) as any;

  test("older than 2 minutes and main still at baseSha: a GET puts it back to pending, so Approve is offered again", async () => {
    const w = makeWorld();
    const p = await stuck(w);
    const body = await view(w, p.id);
    expect(body.proposal.status).toBe("pending");
    const stored = (await w.deps.stores.proposals.get(p.id, { type: "json" })) as any;
    expect(stored).toMatchObject({ status: "pending", lastError: "Publishing was interrupted" });
    expect(stored.approvingAt).toBeUndefined();
    expect(stored.audit.at(-1)).toMatchObject({ action: "approve_interrupted", by: "system" });
    expect(w.githubWrites()).toHaveLength(0);
  });

  test("older than 2 minutes and main moved: a GET marks it stale", async () => {
    const w = makeWorld({ repo: { head: sha("9") } });
    const p = await stuck(w);
    expect((await view(w, p.id)).proposal.status).toBe("stale");
    expect(await statusOf(w, p.id)).toBe("stale");
  });

  test("a live approve (under 2 minutes) is left alone", async () => {
    const w = makeWorld();
    const p = await seedProposal(w, { status: "approving", approvingAt: w.deps.now() - 30_000 });
    expect((await view(w, p.id)).proposal.status).toBe("approving");
    expect(w.githubCalls().filter((c) => c.url.includes("/git/ref/"))).toHaveLength(0);
  });

  test("Approve on a stuck proposal recovers it and publishes once", async () => {
    const w = makeWorld();
    const p = await stuck(w);
    const res = await approve(w, p.id);
    expect(res.status).toBe(200);
    expect(await statusOf(w, p.id)).toBe("committed");
    expect(w.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
  });

  test("Approve on a stuck proposal whose base moved gives 409 stale and no writes", async () => {
    const w = makeWorld({ repo: { head: sha("9") } });
    const p = await stuck(w);
    const res = await approve(w, p.id);
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("stale");
    expect(w.githubWrites()).toHaveLength(0);
  });

  test("a recovery that fails to reach GitHub leaves it approving", async () => {
    const w = makeWorld();
    const p = await stuck(w);
    w.deps.fetch = (async () => new Response("{}", { status: 500 })) as typeof fetch;
    expect((await view(w, p.id)).proposal.status).toBe("approving");
  });
});

describe("GET /api/proposals keeps pending items (_lib/proposals.ts listProposals)", () => {
  test("with more than the limit stored, an old pending proposal is still listed first", async () => {
    const w = makeWorld();
    for (let i = 0; i < LIST_LIMIT + 10; i++) {
      await seedProposal(w, { id: "prop_" + String(i).padStart(32, "c"), status: "committed", createdAt: 1000 + i });
    }
    await seedProposal(w, { id: "prop_" + "p".repeat(32), status: "pending", createdAt: 1 });
    const body = await (await makeHandler(w.deps)(get("/api/proposals"), asContext(ctxFor(await sessionCookie(w, "owner"))))).json();
    expect(body.proposals).toHaveLength(LIST_LIMIT);
    expect(body.proposals[0]).toMatchObject({ id: "prop_" + "p".repeat(32), status: "pending" });
    const pending = await (await makeHandler(w.deps)(get("/api/proposals?status=pending"), asContext(ctxFor(await sessionCookie(w, "owner"))))).json();
    expect(pending.proposals.map((x: any) => x.id)).toEqual(["prop_" + "p".repeat(32)]);
  });
});
