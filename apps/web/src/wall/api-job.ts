import type { ApiResult } from "./api.ts";

/** What one poll found: the job still running, no answer at all, or the final result. */
export type PollOutcome<T> = "pending" | "unanswered" | ApiResult<T>;

export type JobLoop<T> = {
  /** The pause before every poll, the first one included. */
  readonly intervalMs: number;
  /** No poll starts later than this after the loop began; the job is cancelled then. */
  readonly deadlineMs: number;
  /** Polls without an answer in a row that are tolerated: a poll is free and idempotent. */
  readonly failures: number;
  /** One poll. It must not throw. */
  readonly poll: (signal: AbortSignal | undefined) => Promise<PollOutcome<T>>;
  /** Best effort and not waited for: the job is paid either way, a queued one is stopped. */
  readonly cancel: () => void;
};

/** Resolves after `ms`; rejects at once when `signal` aborts. */
export function pause(
  ms: number,
  signal: AbortSignal | undefined,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new Error("aborted"));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Polls until the result, a final error, the deadline or the caller's abort. An abort and the
 * deadline cancel the job; so does nothing else. More than `failures` unanswered polls in a row
 * is `network`; an answered poll resets the count.
 */
export async function awaitJob<T>(
  loop: JobLoop<T>,
  signal: AbortSignal | undefined,
): Promise<ApiResult<T>> {
  const startedAt = Date.now();
  let unanswered = 0;
  for (;;) {
    try {
      await pause(loop.intervalMs, signal);
    } catch {
      loop.cancel();
      return { ok: false, code: "network" };
    }
    if (Date.now() - startedAt > loop.deadlineMs) {
      loop.cancel();
      return { ok: false, code: "model_timeout" };
    }
    const answer = await loop.poll(signal);
    if (signal?.aborted === true) {
      loop.cancel();
      return { ok: false, code: "network" };
    }
    if (answer === "unanswered") {
      unanswered += 1;
      if (unanswered > loop.failures) return { ok: false, code: "network" };
    } else {
      unanswered = 0;
      if (answer !== "pending") return answer;
    }
  }
}
