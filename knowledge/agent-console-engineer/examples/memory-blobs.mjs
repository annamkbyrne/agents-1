// In-memory stand-in for a Netlify Blobs store (getStore) with the same etag semantics
// used by setJSON({ onlyIfMatch, onlyIfNew }) and getWithMetadata(). For tests only.
import { randomUUID } from "node:crypto";

export function memoryStore() {
  const data = new Map(); // key -> { value, etag }
  return {
    async get(key, { type } = {}) {
      const e = data.get(key);
      if (!e) return null;
      return type === "json" ? structuredClone(e.value) : JSON.stringify(e.value);
    },
    async getWithMetadata(key) {
      const e = data.get(key);
      return e ? { data: structuredClone(e.value), etag: e.etag, metadata: {} } : null;
    },
    async setJSON(key, value, { onlyIfMatch, onlyIfNew } = {}) {
      const cur = data.get(key);
      if (onlyIfNew && cur) return { modified: false };
      if (onlyIfMatch && (!cur || cur.etag !== onlyIfMatch)) return { modified: false };
      const etag = randomUUID();
      data.set(key, { value: structuredClone(value), etag });
      return { modified: true, etag };
    },
    async delete(key) { data.delete(key); },
  };
}
