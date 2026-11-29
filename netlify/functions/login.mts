// POST /api/login. Netlify rate-limit rule 1 of 2 (Free plan): 10 per 60 s per IP.
// Order (R2/R3/R4): method, CSRF, lockout (no scrypt while locked), body schema, verify, session.
// Shape reference: knowledge/netlify-engineer/examples/login-function.mjs (which lacks lockout and CSRF; don't copy).
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { defaultDeps, guarded, apiError, json, readJson, logEvent, type Deps } from "./_lib/http.ts";
import { allowedOrigins, isSameOriginJsonPost } from "./_lib/csrf.ts";
import { loginLockRemaining, recordLoginFailure, verifyClientCode, verifyOwnerPassword } from "./_lib/auth.ts";
import { createSession } from "./_lib/session.ts";

const text = z.string().min(1).max(200);
const Body = z.discriminatedUnion("role", [
  z.object({ role: z.literal("client"), code: text, next: z.string().max(300).optional() }).strict(),
  z.object({ role: z.literal("owner"), password: text, next: z.string().max(300).optional() }).strict(),
]);

export function makeHandler(deps: Deps) {
  return guarded("login", async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    const done = (res: Response, extra: { code?: string; kind?: string; locked?: boolean } = {}) => {
      logEvent({ requestId, route: "login", status: res.status, ...extra });
      return res;
    };
    if (req.method !== "POST") return done(apiError(405, "bad_request", "Use POST.", { requestId }));
    if (!isSameOriginJsonPost(req, allowedOrigins(req, deps.env))) return done(apiError(403, "forbidden", "That request wasn't allowed.", { requestId }), { code: "forbidden" });

    const left = await loginLockRemaining(deps, ctx.ip);
    if (left > 0) {
      return done(apiError(429, "locked", "Too many attempts. Try again in 15 minutes.", { requestId }, { "retry-after": String(left) }), { code: "locked", locked: true });
    }

    const parsed = await readJson(req, Body, 1024, { requestId });
    if (!parsed.ok) return done(parsed.response, { code: "bad_request" });
    const body = parsed.data;

    let clientId: string | undefined;
    let ok: boolean;
    if (body.role === "owner") {
      ok = await verifyOwnerPassword(body.password, deps.env);
    } else {
      const res = await verifyClientCode(body.code, deps.env);
      ok = res.ok;
      if (res.ok) clientId = res.clientId;
    }

    if (!ok) {
      // A success never clears this counter (R4.2); failures age out on their own.
      await recordLoginFailure(deps, ctx.ip);
      return done(apiError(401, "invalid_login", "That didn't match.", { requestId }), { code: "invalid_login", kind: body.role, locked: false });
    }

    await createSession(deps, ctx, body.role, clientId); // new id, old record deleted (R5.1)
    return done(json(200, { ok: true, role: body.role }, { requestId }), { kind: body.role });
  });
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = {
  path: "/api/login",
  method: "POST",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
