// One time budget per request, taken at request entry and shared by Claude, tools and GitHub.
// Netlify sync and streaming functions stop at 60 s, not configurable
// (https://docs.netlify.com/build/functions/overview/ and the long-job-patterns skill), so every
// step that waits on the network reads the same clock instead of starting its own timer.

/** Chat and step: stop work 50 s after entry, leaving ~10 s to save state and record usage. */
export const REQUEST_BUDGET_MS = 50_000;
/** Approve: GitHub reads, tree, commit and ref update all share this. */
export const APPROVE_BUDGET_MS = 45_000;
/** Don't start a tool round with less than this left: leave the tool_use unanswered instead. */
export const TOOL_MIN_MS = 10_000;

export interface Deadline {
  /** Absolute time (ms since epoch, on the deps clock) when work must have stopped. */
  readonly at: number;
  /** Milliseconds left, never negative. */
  remaining(): number;
}

export function startDeadline(now: () => number, budgetMs: number): Deadline {
  const at = now() + budgetMs;
  return { at, remaining: () => Math.max(0, at - now()) };
}
