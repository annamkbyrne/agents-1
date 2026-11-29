// Proposal storage and the Approve state machine (ADR 0005; threat model R9).
// Port of knowledge/agent-console-engineer/examples/approve-commit.mjs.
//
//   pending ──CAS──► approving ──► committed
//      │                 ├──────► rejected   (allow-list re-check failed; no GitHub call at all)
//      │                 ├──────► stale      (head != baseSha, or ref update not a fast-forward)
//      │                 ├──────► pending    (unexpected GitHub error or deadline, lastError set; owner may retry)
//      │                 └─(stuck)─► stale | pending  (recoverStuckApproving: the function died mid-approve)
//      └──CAS──► rejected (owner clicked Reject)
//
// Only approveProposal() writes to GitHub, and only after the owner's request. The CAS from
// pending to approving happens before any GitHub call, so one proposal gives at most one commit.
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Deps } from "./http.ts";
import type { GitHub } from "./github.ts";
import { checkPath, checkProposal, riskFlags, revealHiddenChars, HIDDEN_CHARS, type ProposedFile, type RiskFlag } from "./allowlist.ts";

export type ProposalStatus = "pending" | "approving" | "committed" | "rejected" | "stale";

export interface Proposal {
  id: string;
  status: ProposalStatus;
  agentId: string;
  title: string;
  summary: string;
  files: ProposedFile[];
  baseSha: string;
  source: { conversationId?: string; jobId?: string };
  createdAt: number;
  flags: RiskFlag[];
  audit: { at: number; action: string; by: string; reason?: string }[];
  commitSha?: string;
  commitUrl?: string;
  approvedAt?: number;
  /** When the current approve attempt claimed the proposal (for recovering a dead function). */
  approvingAt?: number;
  lastError?: string;
  rejectReasons?: string[];
}

/** R2.7: prop_ plus 20 to 40 safe characters. */
export const PROPOSAL_ID_RE = /^prop_[A-Za-z0-9_-]{20,40}$/;
const SHA_RE = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

export const ProposalInputSchema = z.object({
  title: z.string().trim().min(1).max(100),
  summary: z.string().max(2000),
  files: z.array(z.object({
    path: z.string().max(300),
    action: z.enum(["create", "update", "delete"]),
    content: z.string().optional(),
  }).strict()).min(1).max(20),
}).strict();

/**
 * A deterministic id when the caller passes an idempotency key (source + tool_use id), so a
 * retried background job or a repeated step stores the same proposal once (ST-65).
 */
function newProposalId(key?: string): string {
  if (key) return `prop_${createHash("sha256").update(`proposal:${key}`).digest("base64url").slice(0, 32)}`;
  return `prop_${randomUUID().replace(/-/g, "")}`;
}

/** Titles go into a commit subject: one line, no control characters. */
function oneLine(s: string, max: number): string {
  return s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

export function commitMessage(p: Pick<Proposal, "agentId" | "title" | "summary" | "id">): string {
  return `agent(${p.agentId}): ${oneLine(p.title, 100)}\n\n${p.summary.replace(/\u0000/g, "")}\n\nProposal: ${p.id}\nApproved-by: owner`;
}

export async function createProposal(
  deps: Deps,
  input: { agentId: string; title: string; summary: string; files: ProposedFile[]; baseSha: string; source: object; idempotencyKey?: string },
): Promise<{ ok: true; id: string; existed?: boolean } | { ok: false; errors: string[] }> {
  const parsed = ProposalInputSchema.safeParse({ title: input.title, summary: input.summary, files: input.files });
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).slice(0, 20) };
  const check = checkProposal(parsed.data.files);
  if (!check.ok) return check;
  if (!SHA_RE.test(input.baseSha)) return { ok: false, errors: ["invalid base commit"] };

  const files: ProposedFile[] = parsed.data.files.map((f) =>
    f.action === "delete" ? { path: f.path, action: "delete" } : { path: f.path, action: f.action, content: f.content });
  const src = input.source as { conversationId?: unknown; jobId?: unknown };
  const id = newProposalId(input.idempotencyKey);
  const now = deps.now();
  const proposal: Proposal = {
    id, status: "pending", agentId: input.agentId,
    title: oneLine(parsed.data.title, 100), summary: parsed.data.summary,
    files, baseSha: input.baseSha,
    source: {
      ...(typeof src?.conversationId === "string" ? { conversationId: src.conversationId } : {}),
      ...(typeof src?.jobId === "string" ? { jobId: src.jobId } : {}),
    },
    createdAt: now,
    flags: [...new Set(files.flatMap((f) => riskFlags(f)))],
    audit: [{ at: now, action: "proposed", by: `agent:${input.agentId}` }],
  };
  const res = await deps.stores.proposals.setJSON(id, proposal, { onlyIfNew: true });
  if (!res.modified) {
    // Same idempotency key seen before: it's the same proposal, not a new one.
    if (input.idempotencyKey && (await deps.stores.proposals.get(id, { type: "json" }))) return { ok: true, id, existed: true };
    return { ok: false, errors: ["could not store proposal"] };
  }
  return { ok: true, id };
}

export type ApproveResult =
  | { status: "committed"; commitSha: string; commitUrl: string }
  | { status: "stale" | "already_decided" | "not_found" }
  | { status: "rejected_paths"; errors: string[] };

/**
 * An approve that claimed the proposal but never finished (the function hit Netlify's 60 s limit or
 * crashed) leaves it "approving" for good. Any approving proposal older than this is recovered.
 * Approve itself gives up after APPROVE_BUDGET_MS (45 s), so 2 minutes is safely past any live attempt.
 */
export const APPROVING_STUCK_MS = 2 * 60_000;

export function isStuckApproving(p: Proposal, now: number): boolean {
  if (p.status !== "approving") return false;
  // Older records have no approvingAt: use the audit entry, then createdAt (a claim can't predate it).
  const at = p.approvingAt ?? [...(p.audit ?? [])].reverse().find((e) => e.action === "approving")?.at ?? p.createdAt ?? 0;
  return now - at > APPROVING_STUCK_MS;
}

/**
 * Recovers a stuck "approving" proposal by compare-and-swap: "stale" if the branch moved off
 * baseSha (the commit may have landed, or someone else pushed: either way the owner must re-review),
 * otherwise back to "pending" (nothing was published; the owner can approve again).
 * Returns the proposal as it now stands, or null if it wasn't stuck or GitHub couldn't be asked.
 */
export async function recoverStuckApproving(deps: Deps, gh: GitHub | null, id: string): Promise<{ proposal: Proposal; etag: string } | null> {
  if (!gh || !PROPOSAL_ID_RE.test(id)) return null;
  const kv = deps.stores.proposals;
  const cur = await kv.getWithMetadata(id, { type: "json" });
  if (!cur) return null;
  const p = cur.data as Proposal;
  if (!isStuckApproving(p, deps.now())) return null;
  let head: string;
  try { head = await gh.getHeadSha(deps.env.GITHUB_BRANCH); } catch { return null; }
  const at = deps.now();
  const status: ProposalStatus = head === p.baseSha ? "pending" : "stale";
  const next: Proposal = {
    ...p, status, approvingAt: undefined,
    ...(status === "pending" ? { lastError: "Publishing was interrupted" } : {}),
    audit: [...(p.audit ?? []), { at, action: status === "pending" ? "approve_interrupted" : "stale", by: "system" }],
  };
  const r = await kv.setJSON(id, next, { onlyIfMatch: cur.etag });
  if (!r.modified || !r.etag) {
    // Someone else recovered (or decided) it first: report what's there now.
    const now = await kv.getWithMetadata(id, { type: "json" });
    return now ? { proposal: now.data as Proposal, etag: now.etag } : null;
  }
  return { proposal: next, etag: r.etag };
}

export async function approveProposal(deps: Deps, gh: GitHub, id: string, confirmBaseSha: string): Promise<ApproveResult> {
  if (!PROPOSAL_ID_RE.test(id)) return { status: "not_found" };
  const kv = deps.stores.proposals;
  let cur = await kv.getWithMetadata(id, { type: "json" });
  if (!cur) return { status: "not_found" };
  if (isStuckApproving(cur.data as Proposal, deps.now())) {
    // A previous approve died mid-way. Recover first; if that puts it back to pending, carry on.
    const rec = await recoverStuckApproving(deps, gh, id);
    if (!rec) return { status: "already_decided" };
    if (rec.proposal.status === "stale") return { status: "stale" };
    cur = { ...cur, data: rec.proposal, etag: rec.etag };
  }
  const p = cur.data as Proposal;
  if (p.status !== "pending") return { status: "already_decided" };
  // The owner reviewed a diff against confirmBaseSha. If that isn't the proposal's base, the screen
  // was out of date: don't claim, don't change state.
  if (confirmBaseSha !== p.baseSha) return { status: "stale" };

  // 1. Claim (compare-and-swap) before anything else, so a double click or second tab can't commit twice.
  const claimedAt = deps.now();
  const approving: Proposal = { ...p, status: "approving", approvingAt: claimedAt, audit: [...(p.audit ?? []), { at: claimedAt, action: "approving", by: "owner" }] };
  const claim = await kv.setJSON(id, approving, { onlyIfMatch: cur.etag });
  if (!claim.modified || !claim.etag) return { status: "already_decided" };
  let etag = claim.etag;

  const finish = async (next: Proposal): Promise<void> => {
    const r = await kv.setJSON(id, { ...next, approvingAt: undefined }, { onlyIfMatch: etag });
    if (r.etag) etag = r.etag;
  };

  // 2. Complete mediation: re-check the stored files with the CURRENT allow-list (R9.3.3).
  const check = checkProposal(p.files);
  if (!check.ok) {
    await finish({ ...approving, status: "rejected", rejectReasons: check.errors,
      audit: [...approving.audit, { at: deps.now(), action: "rejected", by: "allow-list" }] });
    return { status: "rejected_paths", errors: check.errors };
  }

  const branch = deps.env.GITHUB_BRANCH;
  try {
    // 3. The branch must still be at the commit the owner reviewed against.
    const head = await gh.getHeadSha(branch);
    if (head !== p.baseSha) {
      await finish({ ...approving, status: "stale", audit: [...approving.audit, { at: deps.now(), action: "stale", by: "system" }] });
      return { status: "stale" };
    }
    // 4. One atomic commit: base_tree + parents [head] + fast-forward-only ref update (github.ts).
    const out = await gh.commitFiles({ branch, parentSha: head, files: p.files, message: commitMessage(p) });
    if (!out.ok) {
      await finish({ ...approving, status: "stale", audit: [...approving.audit, { at: deps.now(), action: "stale", by: "system" }] });
      return { status: "stale" };
    }
    const at = deps.now();
    await finish({ ...approving, status: "committed", commitSha: out.commitSha, commitUrl: out.commitUrl, approvedAt: at,
      lastError: undefined, audit: [...approving.audit, { at, action: "approved", by: "owner" }] });
    return { status: "committed", commitSha: out.commitSha, commitUrl: out.commitUrl };
  } catch (e) {
    // Unexpected GitHub failure, or the deadline (github.ts skips the ref update when under 10 s are
    // left): back to pending so the owner can retry. If the ref update had in fact landed, the retry
    // sees head != baseSha and goes stale, so it can't commit twice.
    const status = (e as { status?: unknown })?.status;
    await finish({ ...approving, status: "pending", lastError: `GitHub ${typeof status === "number" ? status : "error"}`,
      audit: [...approving.audit, { at: deps.now(), action: "approve_failed", by: "system" }] });
    throw e;
  }
}

export async function rejectProposal(deps: Deps, id: string, reason?: string): Promise<{ status: "rejected" | "already_decided" | "not_found" }> {
  if (!PROPOSAL_ID_RE.test(id)) return { status: "not_found" };
  const kv = deps.stores.proposals;
  const cur = await kv.getWithMetadata(id, { type: "json" });
  if (!cur) return { status: "not_found" };
  const p = cur.data as Proposal;
  if (p.status !== "pending") return { status: "already_decided" };
  const next: Proposal = {
    ...p, status: "rejected",
    audit: [...(p.audit ?? []), { at: deps.now(), action: "rejected", by: "owner", ...(reason ? { reason: reason.slice(0, 500) } : {}) }],
  };
  const r = await kv.setJSON(id, next, { onlyIfMatch: cur.etag });
  return r.modified ? { status: "rejected" } : { status: "already_decided" };
}

// ---------------------------------------------------------------------------------------------
// Read side for the console.

export async function getProposal(deps: Deps, id: string): Promise<Proposal | null> {
  if (!PROPOSAL_ID_RE.test(id)) return null;
  return (await deps.stores.proposals.get(id, { type: "json" })) as Proposal | null;
}

export interface ProposalSummary { id: string; title: string; agentId: string; status: ProposalStatus; createdAt: number; fileCount: number; flags: RiskFlag[] }

const STATUS_ORDER: Record<ProposalStatus, number> = { pending: 0, approving: 1, stale: 2, committed: 3, rejected: 4 };

/** Most items the list returns. Applied after filtering and sorting, so pending ones are never cut. */
export const LIST_LIMIT = 200;
const LIST_READ_CONCURRENCY = 20;

export async function listProposals(deps: Deps, status?: ProposalStatus): Promise<ProposalSummary[]> {
  const kv = deps.stores.proposals;
  // Without `paginate`, Blobs list() returns every key. Read them all, then filter, sort and cut.
  const keys = (await kv.list({ prefix: "prop_" })).blobs.map((b) => b.key);
  const all: (Proposal | null)[] = [];
  for (let i = 0; i < keys.length; i += LIST_READ_CONCURRENCY) {
    const batch = keys.slice(i, i + LIST_READ_CONCURRENCY);
    all.push(...(await Promise.all(batch.map((k) => kv.get(k, { type: "json" }) as Promise<Proposal | null>))));
  }
  return all
    .filter((p): p is Proposal => !!p && (!status || p.status === status))
    .map((p) => ({ id: p.id, title: p.title, agentId: p.agentId, status: p.status, createdAt: p.createdAt, fileCount: p.files.length, flags: p.flags ?? [] }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.createdAt - a.createdAt)
    .slice(0, LIST_LIMIT);
}

export interface FileView {
  path: string;
  action: ProposedFile["action"];
  oldContent: string | null;
  newContent: string | null;
  flags: RiskFlag[];
  /** Reason from the current allow-list, if this file would be refused on Approve. */
  blocked: string | null;
}

/**
 * The review screen's data: each file with its content at baseSha (from GitHub) and its flags.
 * Files outside src/content come first (S12). Old content is only fetched for allowed paths.
 */
export async function proposalView(deps: Deps, gh: GitHub | null, p: Proposal): Promise<{ proposal: PublicProposal; files: FileView[]; loadErrors: number }> {
  let loadErrors = 0;
  const files = await Promise.all(p.files.map(async (f): Promise<FileView> => {
    const blocked = checkPath(f.path);
    let oldContent: string | null = null;
    if (!blocked && f.action !== "create" && gh) {
      try { oldContent = await gh.getFile(f.path, p.baseSha); } catch { loadErrors++; }
    } else if (!blocked && f.action !== "create" && !gh) loadErrors++;
    return {
      path: f.path, action: f.action, oldContent,
      newContent: f.action === "delete" ? null : f.content ?? "",
      flags: riskFlags(f, oldContent), blocked,
    };
  }));
  files.sort((a, b) => Number(a.path.startsWith("src/content/")) - Number(b.path.startsWith("src/content/")));
  return { proposal: publicProposal(p), files, loadErrors };
}

export interface PublicProposal {
  id: string; status: ProposalStatus; agentId: string; title: string; summary: string;
  baseSha: string; createdAt: number; flags: RiskFlag[]; fileCount: number;
  commitSha?: string; commitUrl?: string; approvedAt?: number;
  hiddenCharacters: boolean; source: Proposal["source"];
  audit: { at: number; action: string; by: string }[];
}

/** What the browser sees. lastError stays server-side beyond a fixed flag; files go in `files`. */
export function publicProposal(p: Proposal): PublicProposal {
  return {
    id: p.id, status: p.status, agentId: p.agentId, title: p.title, summary: p.summary,
    baseSha: p.baseSha, createdAt: p.createdAt, flags: p.flags ?? [], fileCount: p.files.length,
    ...(p.commitSha ? { commitSha: p.commitSha, commitUrl: p.commitUrl, approvedAt: p.approvedAt } : {}),
    hiddenCharacters: HIDDEN_CHARS.test(p.title) || HIDDEN_CHARS.test(p.summary),
    source: p.source ?? {},
    audit: (p.audit ?? []).map(({ at, action, by }) => ({ at, action, by })),
  };
}

export { revealHiddenChars };
