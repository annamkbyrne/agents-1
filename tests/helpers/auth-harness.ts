// Shared by the auth/session/download tests: real hashes, in-memory Blobs, a controllable clock,
// and a tiny "browser" that keeps cookies between requests. No network.
import type { Context } from "@netlify/functions";
import { fakeContext } from "./fake-context.ts";
import { memoryStores } from "./memory-blobs.ts";
import { fakeEnvSource, TEST_CLIENT_CODE, TEST_CLIENT_ID, TEST_ORIGIN, TEST_OWNER_PASSWORD } from "./env.ts";
import { readEnv } from "../../netlify/functions/_lib/env.ts";
import { hashSecret } from "../../netlify/functions/_lib/auth.ts";
import type { Deps } from "../../netlify/functions/_lib/http.ts";
import type { Stores } from "../../netlify/functions/_lib/blobs.ts";

let hashes: Promise<{ owner: string; client: string }> | undefined;
function getHashes() {
  hashes ??= (async () => ({ owner: await hashSecret(TEST_OWNER_PASSWORD), client: await hashSecret(TEST_CLIENT_CODE) }))();
  return hashes;
}

export async function makeWorld(files: Parameters<typeof memoryStores>[0] = {}, envOver: Record<string, string | undefined> = {}) {
  const h = await getHashes();
  const env = readEnv({ ...fakeEnvSource({ OWNER_PASSWORD_HASH: h.owner, CLIENT_ACCESS_CODES_HASH: { [TEST_CLIENT_ID]: h.client } }), ...envOver });
  const clock = { t: Date.UTC(2026, 10, 29, 12, 0, 0) };
  const stores = memoryStores(files);
  const deps: Deps = {
    env,
    stores: stores as unknown as Stores,
    fetch: (() => { throw new Error("network is not allowed in tests"); }) as unknown as typeof fetch,
    now: () => clock.t,
  };
  return { deps, stores, clock, env };
}

export type World = Awaited<ReturnType<typeof makeWorld>>;

export function jsonPost(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${TEST_ORIGIN}${path}`, {
    method: "POST",
    headers: { origin: TEST_ORIGIN, "content-type": "application/json", "sec-fetch-site": "same-origin", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${TEST_ORIGIN}${path}`, { method: "GET", headers });
}

/** Keeps cookies like a browser: applies Set-Cookie operations recorded by the fake context. */
export class Browser {
  jar: Record<string, string> = {};
  ip: string;
  constructor(ip = "203.0.113.7") { this.ip = ip; }
  ctx(params: Record<string, string> = {}) {
    return fakeContext({ cookies: { ...this.jar }, ip: this.ip, params });
  }
  async run(handler: (req: Request, ctx: Context) => Promise<Response>, req: Request, params: Record<string, string> = {}) {
    const ctx = this.ctx(params);
    const res = await handler(req, ctx as unknown as Context);
    await ctx.settled();
    for (const c of ctx.setCalls) {
      if (c.maxAge === 0) delete this.jar[c.name]; else this.jar[c.name] = c.value;
    }
    return { res, ctx };
  }
}

export async function ownerLogin(world: World, login: (req: Request, ctx: Context) => Promise<Response>, b = new Browser()) {
  const out = await b.run(login, jsonPost("/api/login", { role: "owner", password: TEST_OWNER_PASSWORD }));
  if (out.res.status !== 200) throw new Error(`owner login failed: ${out.res.status}`);
  return b;
}
export async function clientLogin(world: World, login: (req: Request, ctx: Context) => Promise<Response>, b = new Browser()) {
  const out = await b.run(login, jsonPost("/api/login", { role: "client", code: TEST_CLIENT_CODE }));
  if (out.res.status !== 200) throw new Error(`client login failed: ${out.res.status}`);
  return b;
}
