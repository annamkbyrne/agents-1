// Fake Netlify Context for calling handlers directly: ip, requestId, params, Map-backed cookies
// that record Set-Cookie operations, and a waitUntil that collects promises.
export interface CookieSet { name: string; value: string; [opt: string]: unknown }
export interface CookieDelete { name: string; [opt: string]: unknown }

export interface FakeContextOptions {
  cookies?: Record<string, string>;
  ip?: string;
  params?: Record<string, string>;
  requestId?: string;
}

export function fakeContext(opts: FakeContextOptions = {}) {
  const jar = new Map<string, string>(Object.entries(opts.cookies ?? {}));
  const setCalls: CookieSet[] = [];
  const deleteCalls: CookieDelete[] = [];
  const pending: Promise<unknown>[] = [];
  const ctx = {
    ip: opts.ip ?? "203.0.113.7",
    requestId: opts.requestId ?? "req-test-0001",
    params: opts.params ?? {},
    geo: {},
    site: { id: "site-test", name: "solo-journal-test", url: "https://solo-journal.test" },
    account: { id: "acct-test" },
    deploy: { id: "deploy-test" },
    server: { region: "test" },
    cookies: {
      get: (name: string) => jar.get(name),
      set: (c: CookieSet) => { jar.set(c.name, c.value); setCalls.push({ ...c }); },
      delete: (nameOrOpts: string | CookieDelete) => {
        const o = typeof nameOrOpts === "string" ? { name: nameOrOpts } : nameOrOpts;
        jar.delete(o.name); deleteCalls.push({ ...o });
      },
    },
    waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p)); },
    next: async () => new Response("next"),
    json: (body: unknown, init?: ResponseInit) => Response.json(body, init),
    log: (..._args: unknown[]) => {},
    rewrite: async () => new Response(null, { status: 404 }),
    /** Test helpers. */
    setCalls,
    deleteCalls,
    /** Await everything handed to waitUntil (including work queued while settling). */
    async settled() {
      while (pending.length) await Promise.allSettled(pending.splice(0));
    },
  };
  return ctx;
}

export type FakeContext = ReturnType<typeof fakeContext>;
