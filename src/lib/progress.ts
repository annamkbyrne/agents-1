// Training progress. Device-only in v1 (flows doc S5 and open question 1): localStorage, one key per training.
export interface Progress {
  done: number[]; // zero-based lesson indexes that are done, sorted
  total: number;
  title: string;
  updated: number; // epoch ms, picks "Continue your training"
}

export const PROGRESS_PREFIX = "sj-progress:";

export function progressKey(slug: string): string {
  return `${PROGRESS_PREFIX}${slug}`;
}

export function emptyProgress(title: string, total: number): Progress {
  return { done: [], total, title, updated: 0 };
}

/** Pure: returns a new record with lesson `index` marked or unmarked. Ignores indexes outside the training. */
export function setLessonDone(p: Progress, index: number, done: boolean, now: number): Progress {
  if (!Number.isInteger(index) || index < 0 || index >= p.total) return p;
  const set = new Set(p.done);
  if (done) set.add(index);
  else set.delete(index);
  return { ...p, done: [...set].sort((a, b) => a - b), updated: now };
}

/** First lesson not yet done, or null when finished. */
export function nextLessonIndex(p: Progress): number | null {
  for (let i = 0; i < p.total; i += 1) if (!p.done.includes(i)) return i;
  return null;
}

export function progressSummary(p: Progress): string {
  return `${p.done.length} of ${p.total} lessons done`;
}

/** Parse a stored value defensively: localStorage can hold anything. */
export function parseProgress(raw: string | null): Progress | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return null;
    const o = v as Record<string, unknown>;
    if (!Array.isArray(o.done) || typeof o.total !== "number" || typeof o.title !== "string" || typeof o.updated !== "number") return null;
    const done = o.done.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < (o.total as number));
    return { done: [...new Set(done)].sort((a, b) => a - b), total: o.total, title: o.title.slice(0, 200), updated: o.updated };
  } catch {
    return null;
  }
}

export function loadProgress(slug: string): Progress | null {
  try {
    return parseProgress(localStorage.getItem(progressKey(slug)));
  } catch {
    return null;
  }
}

export function saveProgress(slug: string, p: Progress): void {
  try {
    localStorage.setItem(progressKey(slug), JSON.stringify(p));
  } catch {
    /* storage full or blocked: progress simply isn't kept */
  }
}

/** The in-progress training touched most recently, for the Home "Continue" card. */
export function latestInProgress(): { slug: string; progress: Progress } | null {
  let best: { slug: string; progress: Progress } | null = null;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(PROGRESS_PREFIX)) continue;
      const progress = parseProgress(localStorage.getItem(key));
      if (!progress || progress.done.length === 0 || nextLessonIndex(progress) === null) continue;
      if (!best || progress.updated > best.progress.updated) best = { slug: key.slice(PROGRESS_PREFIX.length), progress };
    }
  } catch {
    return null;
  }
  return best;
}
