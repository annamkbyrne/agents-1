// Daily agent budget (ADR 0004; threat model R14.2): 200 Claude calls and AGENT_DAILY_TOKEN_BUDGET
// tokens (default 200,000) per UTC day, counted in Blobs `ratelimits` with compare-and-swap.
//
// Before each Claude call we count the message AND reserve its worst case (estimated input plus
// max_tokens), so two parallel calls can't both squeeze into the last few thousand tokens (ST-62).
// After the call, recordUsage() adds the real usage and releases the reservation. A reservation
// whose function died is ignored after RESERVATION_TTL_MS, so a crash can't freeze the budget.
import type { Deps } from "./http.ts";
import { apiError } from "./http.ts";
import { randomUUID } from "node:crypto";

export const DAILY_MESSAGE_LIMIT = 200;
export const DEFAULT_DAILY_TOKEN_BUDGET = 200_000;
/** Longest a single Claude call can hold a reservation: a background job step stays under 15 min. */
export const RESERVATION_TTL_MS = 16 * 60_000;
const CAS_RETRIES = 5;

export interface BudgetRecord {
  messages: number;
  inputTokens: number;
  outputTokens: number;
  reservations: { id: string; tokens: number; at: number }[];
  updatedAt: number;
}

export function budgetKey(now: number): string {
  return `owner:agents:${new Date(now).toISOString().slice(0, 10)}`;
}

/** The env value, or the default if missing, zero, negative or not a number. Never unlimited. */
export function tokenLimit(deps: Pick<Deps, "env">): number {
  const v = Number(deps.env.AGENT_DAILY_TOKEN_BUDGET);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : DEFAULT_DAILY_TOKEN_BUDGET;
}

/** Seconds until the next UTC midnight (for retry-after). */
export function secondsToUtcMidnight(now: number): number {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now) / 1000));
}

/** Rough token estimate for reservations: about 4 characters per token, rounded up. */
export function estimateTokens(chars: number): number {
  return Math.ceil(Math.max(0, chars) / 4);
}

function emptyRecord(now: number): BudgetRecord {
  return { messages: 0, inputTokens: 0, outputTokens: 0, reservations: [], updatedAt: now };
}

function normalise(raw: unknown, now: number): BudgetRecord {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<BudgetRecord>;
  const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0);
  return {
    messages: num(r.messages),
    inputTokens: num(r.inputTokens),
    outputTokens: num(r.outputTokens),
    reservations: Array.isArray(r.reservations)
      ? r.reservations.filter((x) => x && typeof x.id === "string" && num(x.tokens) > 0 && now - num(x.at) < RESERVATION_TTL_MS)
      : [],
    updatedAt: num(r.updatedAt),
  };
}

function reserved(rec: BudgetRecord): number {
  return rec.reservations.reduce((s, r) => s + r.tokens, 0);
}

/**
 * Compare-and-swap update. `fn` returns the next record, or null to leave it unchanged (refuse).
 * Throws after CAS_RETRIES conflicts so a caller never proceeds without having counted.
 */
async function casUpdate(deps: Deps, key: string, fn: (cur: BudgetRecord) => BudgetRecord | null): Promise<BudgetRecord | null> {
  const kv = deps.stores.ratelimits;
  for (let i = 0; i < CAS_RETRIES; i++) {
    const now = deps.now();
    const cur = await kv.getWithMetadata(key, { type: "json" });
    const rec = cur ? normalise(cur.data, now) : emptyRecord(now);
    const next = fn(rec);
    if (!next) return null;
    next.updatedAt = now;
    const res = await kv.setJSON(key, next, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (res.modified) return next;
  }
  throw new Error("budget update conflict");
}

export type BudgetCheck = { ok: true; reservationId: string; reservedTokens: number } | { ok: false; response: Response };

/**
 * Counts one Claude call and reserves `reserveTokens` (estimated input + max_tokens).
 * Refuses with 429 budget_exhausted, retry-after = seconds to UTC midnight, if either limit would
 * be passed. Call it immediately before every Claude call; the caller must not call Claude on !ok.
 */
export async function checkAndCountMessage(
  deps: Deps,
  opts: { reserveTokens?: number; requestId?: string } = {},
): Promise<BudgetCheck> {
  const now = deps.now();
  const key = budgetKey(now);
  const limit = tokenLimit(deps);
  const reserve = Math.max(0, Math.ceil(opts.reserveTokens ?? 0));
  const reservationId = randomUUID();
  const next = await casUpdate(deps, key, (rec) => {
    const used = rec.inputTokens + rec.outputTokens + reserved(rec);
    if (rec.messages + 1 > DAILY_MESSAGE_LIMIT) return null;
    if (used + reserve > limit) return null;
    return {
      ...rec,
      messages: rec.messages + 1,
      reservations: reserve > 0 ? [...rec.reservations, { id: reservationId, tokens: reserve, at: now }] : rec.reservations,
    };
  });
  if (!next) {
    const res = apiError(429, "budget_exhausted", "You've reached today's agent limit. It resets at midnight UTC.", { requestId: opts.requestId });
    res.headers.set("retry-after", String(secondsToUtcMidnight(now)));
    return { ok: false, response: res };
  }
  return { ok: true, reservationId, reservedTokens: reserve };
}

/** Adds the real usage (cache tokens count as input) and releases the reservation, if any. */
export async function recordUsage(
  deps: Deps,
  usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null },
  reservationId?: string,
): Promise<void> {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  const input = n(usage.input_tokens) + n(usage.cache_creation_input_tokens) + n(usage.cache_read_input_tokens);
  const output = n(usage.output_tokens);
  // The call may have started before midnight; the reservation lives in the key it was made in,
  // but usage counts against today. Releasing from the old key isn't worth a second write.
  await casUpdate(deps, budgetKey(deps.now()), (rec) => ({
    ...rec,
    inputTokens: rec.inputTokens + input,
    outputTokens: rec.outputTokens + output,
    reservations: reservationId ? rec.reservations.filter((r) => r.id !== reservationId) : rec.reservations,
  }));
}

/** Releases a reservation without usage (the Claude call failed before it used anything). */
export async function releaseReservation(deps: Deps, reservationId: string): Promise<void> {
  await casUpdate(deps, budgetKey(deps.now()), (rec) =>
    rec.reservations.some((r) => r.id === reservationId)
      ? { ...rec, reservations: rec.reservations.filter((r) => r.id !== reservationId) }
      : null);
}

export async function getBudget(deps: Deps): Promise<{ date: string; messages: number; messageLimit: number; tokens: number; tokenLimit: number }> {
  const now = deps.now();
  const key = budgetKey(now);
  const raw = await deps.stores.ratelimits.get(key, { type: "json" });
  const rec = raw ? normalise(raw, now) : emptyRecord(now);
  return {
    date: key.slice("owner:agents:".length),
    messages: rec.messages,
    messageLimit: DAILY_MESSAGE_LIMIT,
    tokens: rec.inputTokens + rec.outputTokens,
    tokenLimit: tokenLimit(deps),
  };
}
