// Scheduled @daily (30 s limit for scheduled functions). Deletes expired sessions, old login counters,
// old daily budget counters and old conversations/jobs. Stops at 25 s; the next run continues.
// Not reachable over HTTP. https://docs.netlify.com/build/functions/scheduled-functions/
import type { Config, Context } from "@netlify/functions";
import { defaultDeps, guarded, json, logEvent, type Deps } from "./_lib/http.ts";
import { isSessionAlive, type SessionRecord } from "./_lib/session.ts";
import type { KV } from "./_lib/blobs.ts";

const DAY = 86_400_000;
const BUDGET_MS = 25_000;

export function makeHandler(deps: Deps) {
  return guarded("housekeeping", async (_req: Request, ctx: Context): Promise<Response> => {
    const started = deps.now();
    const out = { sessions: 0, logins: 0, budgets: 0, conversations: 0, jobs: 0, stoppedEarly: false };
    const timeUp = () => deps.now() - started >= BUDGET_MS;

    async function sweep(kv: KV, prefix: string, shouldDelete: (key: string, value: unknown) => boolean, bump: () => void): Promise<boolean> {
      const { blobs } = await kv.list({ prefix });
      for (const { key } of blobs) {
        if (timeUp()) return false;
        const value = await kv.get(key, { type: "json" });
        if (value === null || shouldDelete(key, value)) {
          await kv.delete(key);
          bump();
        }
      }
      return true;
    }
    const now = () => deps.now();
    const updatedBefore = (days: number) => (_k: string, v: unknown) => {
      const t = (v as { updatedAt?: number; createdAt?: number }).updatedAt ?? (v as { createdAt?: number }).createdAt ?? 0;
      return now() - t > days * DAY;
    };

    const steps: Array<() => Promise<boolean>> = [
      () => sweep(deps.stores.sessions, "sess_", (_k, v) => !isSessionAlive(v as SessionRecord, now()), () => out.sessions++),
      () => sweep(deps.stores.ratelimits, "login:", (_k, v) => {
        const r = v as { failures?: number[]; lockedUntil?: number };
        const last = Math.max(r.lockedUntil ?? 0, ...(r.failures ?? [0]));
        return now() - last > DAY;
      }, () => out.logins++),
      () => sweep(deps.stores.ratelimits, "owner:", (k) => {
        const m = /(\d{4}-\d{2}-\d{2})$/.exec(k);
        return !!m && now() - Date.parse(`${m[1]}T00:00:00Z`) > 90 * DAY;
      }, () => out.budgets++),
      () => sweep(deps.stores.jobs, "conv_", updatedBefore(90), () => out.conversations++),
      () => sweep(deps.stores.jobs, "job_", updatedBefore(90), () => out.jobs++),
    ];
    for (const step of steps) {
      if (!(await step())) { out.stoppedEarly = true; break; }
    }
    logEvent({ requestId: ctx?.requestId, route: "housekeeping", status: 200 });
    return json(200, out, { requestId: ctx?.requestId });
  });
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = { schedule: "@daily" };
