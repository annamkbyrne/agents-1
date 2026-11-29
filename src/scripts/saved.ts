// Save for offline: asks the service worker to keep a library page in the saved-* cache and records
// it in IndexedDB so the Saved page can list it. Storage rules: skill browser-storage
// (https://web.dev/articles/storage-for-the-web). Nothing secret is stored here.

export interface SavedMeta {
  title: string;
  type: "article" | "training" | "download" | "other";
  /** Approximate size, shown on the Saved page. */
  sizeKb?: number;
}
export interface SavedItem extends SavedMeta {
  /** Path (and query) of the saved page, for example /library/articles/raise-your-prices/. */
  url: string;
  savedAt: number;
}
export type SaveErrorCode = "offline" | "no_space" | "not_savable" | "bad_response" | "no_worker" | "failed";
export class SaveError extends Error {
  constructor(public code: SaveErrorCode, message = code) {
    super(message);
  }
}

const DB_NAME = "sj-saved";
const STORE = "items";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "url" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Normalise to path + query so the cache key and the IndexedDB key always match. */
export function normaliseUrl(url: string): string {
  const u = new URL(url, location.origin);
  return u.pathname + u.search;
}

/** Sends a message to the active service worker and waits for its reply (or a timeout). */
export async function sendToWorker(message: { type: string; [k: string]: unknown }, timeoutMs = 15000): Promise<{ ok: boolean; code?: string }> {
  if (!("serviceWorker" in navigator)) return { ok: false, code: "no_worker" };
  // `ready` never resolves when no worker is registered (dev server), so don't wait forever.
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
  const worker = reg?.active;
  if (!worker) return { ok: false, code: "no_worker" };
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve({ ok: false, code: "failed" }), timeoutMs);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(e.data);
    };
    worker.postMessage(message, [channel.port2]);
  });
}

/** Saves a library page for offline reading. Throws SaveError with a code the UI maps to copy. */
export async function save(url: string, meta: SavedMeta): Promise<void> {
  const key = normaliseUrl(url);
  const result = await sendToWorker({ type: "SAVE", url: key });
  if (!result.ok) throw new SaveError((result.code as SaveErrorCode) ?? "failed");
  await tx("readwrite", (s) => s.put({ ...meta, url: key, savedAt: Date.now() } satisfies SavedItem));
  // Ask the browser not to evict what the client chose to keep (best effort, needs no prompt in Chromium).
  void navigator.storage?.persist?.();
}

export async function unsave(url: string): Promise<void> {
  const key = normaliseUrl(url);
  const result = await sendToWorker({ type: "UNSAVE", url: key });
  if (!result.ok) throw new SaveError("failed");
  await tx("readwrite", (s) => s.delete(key));
}

/** Saved items, newest first. */
export async function list(): Promise<SavedItem[]> {
  const items = await tx("readonly", (s) => s.getAll() as IDBRequest<SavedItem[]>);
  return items.sort((a, b) => b.savedAt - a.savedAt);
}

export async function isSaved(url: string): Promise<boolean> {
  return (await tx("readonly", (s) => s.getKey(normaliseUrl(url)))) !== undefined;
}

/** Empties the IndexedDB list only (the worker clears the cache). Used by sign out and "Remove all". */
export async function clearList(): Promise<void> {
  await tx("readwrite", (s) => s.clear());
}

/** Bytes used by this site (the Saved page footer: "Using 24 MB on this phone."). */
export async function usageBytes(): Promise<number | null> {
  const est = await navigator.storage?.estimate?.();
  return est?.usage ?? null;
}
