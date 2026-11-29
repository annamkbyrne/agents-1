// A tiny stand-in site for the PWA e2e spec. It serves the REAL public/sw.js, manifest and icons and the
// REAL src/scripts/*.ts (bundled with Vite), plus a handful of hand-written pages and /api stubs.
// Used because the full Astro build was not complete when this was written; the spec itself only depends
// on the contract (paths, element ids), so it can later point at `astro preview` instead.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { build } from "vite";

const root = join(import.meta.dirname, "../..");
const outDir = join(root, "node_modules/.cache/pwa-fixture", String(process.pid));

let bundled: Promise<void> | undefined;
/** Bundles the real page scripts once per worker into <outDir>/_astro/<name>.js. */
export function bundleScripts(): Promise<void> {
  bundled ??= (async () => {
    mkdirSync(outDir, { recursive: true });
    await build({
      root,
      configFile: false,
      logLevel: "silent",
      publicDir: false,
      build: {
        outDir: join(outDir, "_astro"),
        emptyOutDir: true,
        minify: false,
        rollupOptions: {
          input: {
            "sw-register": join(root, "src/scripts/sw-register.ts"),
            "install-hint": join(root, "src/scripts/install-hint.ts"),
            logout: join(root, "src/scripts/logout.ts"),
            saved: join(root, "src/scripts/saved.ts"),
          },
          preserveEntrySignatures: "exports-only",
          output: { format: "es", entryFileNames: "[name].js", chunkFileNames: "chunk-[name].js" },
        },
      },
    });
  })();
  return bundled;
}

export interface Site {
  url: string;
  /** Version the server stamps into sw.js; change it to simulate a new deploy. */
  version: string;
  /** Paths the server saw, in order, with method. */
  hits: string[];
  close(): Promise<void>;
}

const page = (title: string, body: string, scripts = ["sw-register", "install-hint", "logout"]) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="/_astro/site.css">
${scripts.map((s) => `<script type="module" src="/_astro/${s}.js"></script>`).join("\n")}</head>
<body><main><h1>${title}</h1>${body}</main></body></html>`;

export async function startSite(initialVersion = "v1"): Promise<Site> {
  await bundleScripts();
  let apiCounter = 0;
  let libraryCounter = 0;
  const site = { version: initialVersion, hits: [] as string[] } as Site;
  const send = (res: ServerResponse, status: number, type: string, body: string | Buffer, extra: Record<string, string> = {}) => {
    res.writeHead(status, { "content-type": type, ...extra });
    res.end(body);
  };

  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const { pathname } = new URL(req.url ?? "/", "http://x");
    site.hits.push(`${req.method} ${pathname}`);
    if (pathname === "/") return send(res, 200, "text/html", page("Home", '<p><a href="/library/">Library</a> <a href="/login">Login</a></p>'));
    if (pathname === "/offline/") {
      return send(res, 200, "text/html", page("You're offline", '<p id="offline-body">Needs a connection.</p>'));
    }
    if (pathname === "/library/" || pathname.startsWith("/library/articles/")) {
      libraryCounter++;
      return send(res, 200, "text/html", page(pathname === "/library/" ? "Library" : "Article", `<p id="stamp">build ${libraryCounter}</p><button data-logout>Sign out</button>`), {
        "cache-control": "private, no-store", // like the real gate: the SW cache is separate from HTTP caching
      });
    }
    if (pathname === "/login") return send(res, 200, "text/html", page("Sign in", "<p>Sign in</p>", []), { "cache-control": "no-store" });
    if (pathname.startsWith("/console")) return send(res, 200, "text/html", page("Console", "<p>owner</p>", []), { "cache-control": "no-store" });
    if (pathname === "/api/ping") return send(res, 200, "application/json", JSON.stringify({ n: ++apiCounter }), { "cache-control": "no-store" });
    if (pathname === "/api/logout" && req.method === "POST") return send(res, 200, "application/json", '{"ok":true}', { "cache-control": "no-store" });
    if (pathname === "/sw.js") {
      const src = readFileSync(join(root, "public/sw.js"), "utf8").replaceAll("__BUILD_VERSION__", site.version);
      return send(res, 200, "text/javascript", src, { "cache-control": "no-cache", "service-worker-allowed": "/" });
    }
    if (pathname === "/_astro/site.css") return send(res, 200, "text/css", "body{font-family:sans-serif}");
    if (pathname.startsWith("/_astro/")) {
      const f = join(outDir, pathname);
      if (existsSync(f)) return send(res, 200, "text/javascript", readFileSync(f));
    }
    if (pathname === "/manifest.webmanifest") return send(res, 200, "application/manifest+json", readFileSync(join(root, "public/manifest.webmanifest")));
    if (pathname.startsWith("/icons/")) {
      const f = join(root, "public", pathname);
      if (existsSync(f)) return send(res, 200, "image/png", readFileSync(f));
    }
    send(res, 404, "text/plain", "not found");
  };

  const server: Server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  site.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  site.close = () => new Promise((r) => server.close(() => r()));
  return site;
}
