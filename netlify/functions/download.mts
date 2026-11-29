// GET /api/download/:slug. Client or owner. Streams the file from Blobs "files" (key dl_<slug>); never public.
// Headers per threat model R7/T26: attachment, allow-listed type, nosniff, sandboxed CSP, private no-store.
// Streaming functions: 60 s, 20 MB (https://docs.netlify.com/build/functions/api/).
import type { Config, Context } from "@netlify/functions";
import { defaultDeps, guarded, apiError, BASE_HEADERS, logEvent, type Deps } from "./_lib/http.ts";
import { requireRole } from "./_lib/auth.ts";
import { updateJSON } from "./_lib/blobs.ts";

const SLUG = /^[a-z0-9-]{1,80}$/;
const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
};

function extensionOf(filename: unknown): string {
  const m = typeof filename === "string" ? /\.([A-Za-z0-9]{1,5})$/.exec(filename) : null;
  return m ? m[1]!.toLowerCase() : "bin";
}

export function makeHandler(deps: Deps) {
  return guarded("download", async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    const done = (res: Response, code?: string) => { logEvent({ requestId, route: "download", status: res.status, code }); return res; };
    if (req.method !== "GET") return done(apiError(405, "bad_request", "Use GET.", { requestId }));
    const auth = await requireRole(req, ctx, deps, ["client", "owner"]);
    if (!auth.ok) return done(auth.response, auth.response.status === 401 ? "unauthorized" : "forbidden");

    const slug = ctx.params?.slug ?? "";
    if (!SLUG.test(slug)) return done(apiError(404, "not_found", "We couldn't find that file.", { requestId }), "not_found");
    const file = await deps.stores.files.getWithMetadata(`dl_${slug}`, { type: "stream" });
    if (!file) return done(apiError(404, "not_found", "We couldn't find that file.", { requestId }), "not_found");

    const ext = extensionOf(file.metadata?.filename);
    const type = TYPES[ext] ?? "application/octet-stream";
    // Approximate download counter; failures never block the download.
    ctx.waitUntil(updateJSON<{ count: number }>(deps.stores.stats, `downloads:${slug}`, (cur) => ({ count: (cur?.count ?? 0) + 1 })).catch(() => undefined));
    return done(new Response(file.data, {
      status: 200,
      headers: {
        ...BASE_HEADERS,
        "cache-control": "private, no-store",
        "content-type": type,
        "content-disposition": `attachment; filename="${slug}.${ext}"`,
        "content-security-policy": "default-src 'none'; sandbox",
        "cross-origin-resource-policy": "same-origin",
      },
    }));
  });
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = { path: "/api/download/:slug", method: "GET" };
