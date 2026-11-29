// In-memory stand-in for a Netlify Blobs store with the same etag semantics as setJSON
// ({ onlyIfMatch, onlyIfNew }) and getWithMetadata(). Port of
// knowledge/agent-console-engineer/examples/memory-blobs.mjs plus list({ prefix }).
// For tests only.
import { randomUUID } from "node:crypto";

interface Entry { value: unknown; etag: string; metadata: Record<string, unknown> }

export interface MemoryStore {
  get(key: string, opts?: { type?: "json" | "text" }): Promise<unknown | null>;
  getWithMetadata(key: string, opts?: { type?: "json" }): Promise<{ data: unknown; etag: string; metadata: Record<string, unknown> } | null>;
  setJSON(key: string, value: unknown, opts?: { onlyIfMatch?: string; onlyIfNew?: boolean; metadata?: Record<string, unknown> }): Promise<{ modified: boolean; etag?: string }>;
  delete(key: string): Promise<void>;
  list(opts?: { prefix?: string }): Promise<{ blobs: { key: string; etag: string }[] }>;
  /** Test inspection helpers (not part of the KV interface). */
  keys(): string[];
  dump(): Record<string, unknown>;
  /** Number of setJSON calls rejected by onlyIfMatch/onlyIfNew; lets tests prove a conflict happened. */
  readonly conflicts: number;
}

export function memoryStore(): MemoryStore {
  const data = new Map<string, Entry>();
  let conflicts = 0;
  return {
    async get(key, opts) {
      const e = data.get(key);
      if (!e) return null;
      return opts?.type === "json" ? structuredClone(e.value) : JSON.stringify(e.value);
    },
    async getWithMetadata(key) {
      const e = data.get(key);
      return e ? { data: structuredClone(e.value), etag: e.etag, metadata: structuredClone(e.metadata) } : null;
    },
    async setJSON(key, value, opts = {}) {
      const cur = data.get(key);
      if (opts.onlyIfNew && cur) { conflicts++; return { modified: false }; }
      if (opts.onlyIfMatch && (!cur || cur.etag !== opts.onlyIfMatch)) { conflicts++; return { modified: false }; }
      const etag = randomUUID();
      data.set(key, { value: structuredClone(value), etag, metadata: opts.metadata ?? {} });
      return { modified: true, etag };
    },
    async delete(key) { data.delete(key); },
    async list(opts = {}) {
      const prefix = opts.prefix ?? "";
      return { blobs: [...data.entries()].filter(([k]) => k.startsWith(prefix)).map(([key, e]) => ({ key, etag: e.etag })) };
    },
    keys: () => [...data.keys()],
    dump: () => Object.fromEntries([...data.entries()].map(([k, e]) => [k, structuredClone(e.value)])),
    get conflicts() { return conflicts; },
  };
}

/** A read-only "files" store for download tests: getWithMetadata(key, { type: "stream" }). */
export function memoryFilesStore(files: Record<string, { body: string | Uint8Array; contentType: string; filename: string; sizeKb?: number }> = {}) {
  return {
    async getWithMetadata(key: string, _opts?: { type: "stream" }) {
      const f = files[key];
      if (!f) return null;
      const bytes = typeof f.body === "string" ? new TextEncoder().encode(f.body) : f.body;
      const data = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes); c.close(); } });
      return { data, metadata: { contentType: f.contentType, filename: f.filename, sizeKb: f.sizeKb ?? Math.ceil(bytes.length / 1024) } };
    },
  };
}

/** One in-memory store per StoreName from the architecture (section 4). */
export function memoryStores(files: Parameters<typeof memoryFilesStore>[0] = {}) {
  return {
    sessions: memoryStore(),
    jobs: memoryStore(),
    proposals: memoryStore(),
    ratelimits: memoryStore(),
    stats: memoryStore(),
    files: memoryFilesStore(files),
  };
}
