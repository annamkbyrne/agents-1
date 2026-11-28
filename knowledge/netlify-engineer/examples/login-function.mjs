// Netlify Function (modern format) for POST /api/login, with Netlify's code-based rate limit.
// In the repo this is netlify/functions/login.mts. Docs: docs/netlify-platform.md.
// Uses one of the two rate-limit rules allowed on the Free plan.

export const config = {
  path: "/api/login",
  method: "POST",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

const jsonHeaders = {
  "content-type": "application/json",
  "cache-control": "no-store",            // netlify.toml headers don't apply to functions
  "x-content-type-options": "nosniff",
};

export function makeHandler({ verifyPassword, ownerHash, createSession, siteOrigin }) {
  return async (req, context) => {
    if (req.headers.get("origin") !== siteOrigin) return new Response(JSON.stringify({ error: { code: "forbidden", message: "Forbidden" } }), { status: 403, headers: jsonHeaders });
    let body;
    try { body = await req.json(); } catch { body = null; }
    if (!body || typeof body.password !== "string" || body.password.length > 200) {
      return new Response(JSON.stringify({ error: { code: "bad_request", message: "Enter your password." } }), { status: 400, headers: jsonHeaders });
    }
    if (!(await verifyPassword(body.password, ownerHash))) {
      return new Response(JSON.stringify({ error: { code: "invalid_login", message: "That password didn't match." } }), { status: 401, headers: jsonHeaders });
    }
    const cookie = await createSession("owner");            // new session id at every login (OWASP)
    context.cookies.set({ name: "__Host-sj_session", value: cookie, path: "/", httpOnly: true, secure: true, sameSite: "Strict" });
    return new Response(JSON.stringify({ ok: true, requestId: context.requestId }), { status: 200, headers: jsonHeaders });
  };
}
