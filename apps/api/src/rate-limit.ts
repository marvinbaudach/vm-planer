import type { Clock } from "./clock.ts";

const MS_PER_SECOND = 1000;
const HOUR_MS = 60 * 60 * MS_PER_SECOND;
const DAY_MS = 24 * HOUR_MS;

export type Admission =
  { allowed: true } | { allowed: false; retryAfterSeconds: number };

export type RateLimiter = {
  /** Counts one model call for `ip` when allowed; a refusal counts nothing. */
  admit(ip: string): Admission;
  /** What `admit` would answer for `ip`, without counting anything. */
  peek(ip: string): Admission;
};

export type RateLimitOptions = {
  perIpHourly: number;
  globalDaily: number;
  clock: Clock;
};

const toRetryAfter = (ms: number): number =>
  Math.max(1, Math.ceil(ms / MS_PER_SECOND));

/**
 * Per-IP rolling hour plus a global UTC-day cap, in memory. Only model calls
 * are admitted here (cache hits never reach it). The check and the count
 * happen synchronously, so concurrent requests cannot overshoot a cap.
 */
export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const { perIpHourly, globalDaily, clock } = options;
  const hits = new Map<string, number[]>();
  let day = Math.floor(clock() / DAY_MS);
  let dayCount = 0;

  /** The refusal for `ip` now, or `undefined`; it also forgets what has aged out. */
  const refusal = (ip: string): Admission | undefined => {
    const now = clock();

    const today = Math.floor(now / DAY_MS);
    if (today !== day) {
      day = today;
      dayCount = 0;
    }
    for (const [key, times] of hits) {
      const recent = times.filter((t) => now - t < HOUR_MS);
      if (recent.length === 0) hits.delete(key);
      else hits.set(key, recent);
    }

    const recent = hits.get(ip) ?? [];
    const waits: number[] = [];
    const oldest = recent[0];
    if (recent.length >= perIpHourly && oldest !== undefined) {
      waits.push(oldest + HOUR_MS - now);
    }
    if (dayCount >= globalDaily) waits.push((day + 1) * DAY_MS - now);
    return waits.length > 0
      ? { allowed: false, retryAfterSeconds: toRetryAfter(Math.max(...waits)) }
      : undefined;
  };

  return {
    admit(ip) {
      const refused = refusal(ip);
      if (refused !== undefined) return refused;
      hits.set(ip, [...(hits.get(ip) ?? []), clock()]);
      dayCount += 1;
      return { allowed: true };
    },
    peek: (ip) => refusal(ip) ?? { allowed: true },
  };
}
