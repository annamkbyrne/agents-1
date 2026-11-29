// Netlify Blobs access. Site-wide stores only (getStore, never getDeployStore): they survive deploys.
// Docs: https://docs.netlify.com/build/data-and-storage/netlify-blobs/
// Strong consistency for state that must be read-your-writes (sessions, jobs, proposals, rate limits);
// default (eventual, up to 60 s) for files and approximate stats.
import { getStore } from "@netlify/blobs";

export interface KV {
  get(key: string, opts: { type: "json" }): Promise<unknown | null>;
  getWithMetadata(key: string, opts?: { type: "json" }): Promise<{ data: unknown; etag: string; metadata: Record<string, unknown> } | null>;
  setJSON(key: string, value: unknown, opts?: { onlyIfMatch?: string; onlyIfNew?: boolean }): Promise<{ modified: boolean; etag?: string }>;
  delete(key: string): Promise<void>;
  list(opts: { prefix: string }): Promise<{ blobs: { key: string; etag: string }[] }>;
}

export type StoreName = "sessions" | "jobs" | "proposals" | "ratelimits" | "files" | "stats";

export interface FilesStore {
  getWithMetadata(key: string, opts: { type: "stream" }): Promise<{ data: ReadableStream; metadata: { contentType: string; filename: string; sizeKb: number } } | null>;
}

export type Stores = Record<Exclude<StoreName, "files">, KV> & { files: FilesStore };

const CONSISTENCY: Record<StoreName, "strong" | "eventual"> = {
  sessions: "strong",
  jobs: "strong",
  proposals: "strong",
  ratelimits: "strong",
  files: "eventual",
  stats: "eventual",
};

export function openStores(): Stores {
  const open = (name: StoreName) => getStore({ name, consistency: CONSISTENCY[name] });
  return {
    sessions: open("sessions") as unknown as KV,
    jobs: open("jobs") as unknown as KV,
    proposals: open("proposals") as unknown as KV,
    ratelimits: open("ratelimits") as unknown as KV,
    stats: open("stats") as unknown as KV,
    files: open("files") as unknown as FilesStore,
  };
}

/** Compare-and-swap loop: read, apply fn, write with onlyIfMatch (or onlyIfNew). Retries on conflict. */
export async function updateJSON<T>(kv: KV, key: string, fn: (cur: T | null) => T, retries = 8): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const cur = await kv.getWithMetadata(key, { type: "json" });
    const next = fn(cur ? (cur.data as T) : null);
    const res = await kv.setJSON(key, next, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (res.modified) return next;
  }
  throw new Error("blobs: update conflict, retries exhausted");
}
