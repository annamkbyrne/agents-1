// Approve a stored proposal and commit it to GitHub atomically with the Git Database API.
// Docs: knowledge/agent-console-engineer/docs/github-contents-commits.md
// Safety: compare-and-swap on proposal status, allow-list re-checked, stale-base check,
// tree always built on base_tree, ref updated with force:false.
import { checkProposal } from "../../security-expert/examples/allow-list.mjs";

const API = "https://api.github.com";
const GH_VERSION = "2026-03-10"; // pinned; verify against current docs

function gh(fetch, token) {
  return async (method, path, body) => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": GH_VERSION,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(`github ${method} ${path} -> ${res.status}`); e.status = res.status; throw e; }
    return json;
  };
}

/**
 * Returns { status: "committed", commitSha } | { status: "stale" } | { status: "rejected", errors }
 * | { status: "already", proposal } (a second click or retry).
 */
export async function approveProposal({ fetch, token, repo, branch = "main", proposals, id, approvedBy = "owner" }) {
  const cur = await proposals.getWithMetadata(id);
  if (!cur) return { status: "not_found" };
  if (cur.data.status !== "pending") return { status: "already", proposal: cur.data };

  // 1. Claim the proposal (compare-and-swap) so a double click can't commit twice.
  const claim = await proposals.setJSON(id, { ...cur.data, status: "approving" }, { onlyIfMatch: cur.etag });
  if (!claim.modified) return { status: "already", proposal: await proposals.get(id, { type: "json" }) };

  const p = cur.data;
  const fail = async (status, extra = {}) => {
    await proposals.setJSON(id, { ...p, status, ...extra });
    return { status, ...extra };
  };

  // 2. Complete mediation: re-check paths now, not just when proposed.
  const check = checkProposal(p.files);
  if (!check.ok) return fail("rejected", { errors: check.errors });

  const call = gh(fetch, token);
  try {
    // 3. Branch head must still be the commit the owner reviewed against.
    const ref = await call("GET", `/repos/${repo}/git/ref/heads/${branch}`);
    const headSha = ref.object.sha;
    if (headSha !== p.baseSha) return fail("stale", { headSha });

    const headCommit = await call("GET", `/repos/${repo}/git/commits/${headSha}`);

    // 4. New tree on top of the current tree (base_tree is mandatory, or unlisted files get deleted).
    const tree = await call("POST", `/repos/${repo}/git/trees`, {
      base_tree: headCommit.tree.sha,
      tree: p.files.map((f) =>
        f.action === "delete"
          ? { path: f.path, mode: "100644", type: "blob", sha: null }
          : { path: f.path, mode: "100644", type: "blob", content: f.content }),
    });

    const commit = await call("POST", `/repos/${repo}/git/commits`, {
      message: `agent(${p.agentId}): ${p.title}\n\n${p.summary}\n\nProposal: ${p.id}\nApproved-by: ${approvedBy}`,
      tree: tree.sha,
      parents: [headSha],
    });

    // 5. Fast-forward only. A 422 here means main moved after step 3.
    try {
      await call("PATCH", `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
    } catch (e) {
      if (e.status === 422 || e.status === 409) return fail("stale");
      throw e;
    }

    await proposals.setJSON(id, { ...p, status: "committed", commitSha: commit.sha, approvedBy, approvedAt: new Date().toISOString() });
    return { status: "committed", commitSha: commit.sha };
  } catch (e) {
    await proposals.setJSON(id, { ...p, status: "pending", lastError: `GitHub ${e.status ?? "error"}` }); // let the owner retry
    throw e;
  }
}
