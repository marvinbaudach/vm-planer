import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/rate-limit.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function setup(perIpHourly: number, globalDaily: number, start = 0) {
  let now = start;
  const limiter = createRateLimiter({
    perIpHourly,
    globalDaily,
    clock: () => now,
  });
  return {
    limiter,
    advance: (ms: number): void => {
      now += ms;
    },
  };
}

describe("createRateLimiter", () => {
  it("refuses the 21st call within an hour and reports Retry-After", () => {
    const { limiter, advance } = setup(20, 1000);
    for (let i = 0; i < 20; i += 1) {
      expect(limiter.admit("a").allowed).toBe(true);
      advance(1000);
    }
    expect(limiter.admit("a")).toEqual({
      allowed: false,
      retryAfterSeconds: 3600 - 20,
    });
  });

  it("is a rolling window: the oldest call frees a slot after an hour", () => {
    const { limiter, advance } = setup(2, 1000);
    limiter.admit("a");
    advance(HOUR / 2);
    limiter.admit("a");
    expect(limiter.admit("a").allowed).toBe(false);
    advance(HOUR / 2);
    expect(limiter.admit("a").allowed).toBe(true);
    expect(limiter.admit("a").allowed).toBe(false);
  });

  it("keeps IPs apart", () => {
    const { limiter } = setup(1, 1000);
    expect(limiter.admit("a").allowed).toBe(true);
    expect(limiter.admit("b").allowed).toBe(true);
    expect(limiter.admit("a").allowed).toBe(false);
  });

  it("enforces the global cap per UTC day and resets at midnight", () => {
    const { limiter, advance } = setup(100, 3, DAY - 10_000);
    expect(limiter.admit("a").allowed).toBe(true);
    expect(limiter.admit("b").allowed).toBe(true);
    expect(limiter.admit("c").allowed).toBe(true);
    expect(limiter.admit("d")).toEqual({
      allowed: false,
      retryAfterSeconds: 10,
    });
    advance(10_000);
    expect(limiter.admit("d").allowed).toBe(true);
  });

  it("does not count refusals", () => {
    const { limiter, advance } = setup(1, 2);
    expect(limiter.admit("a").allowed).toBe(true);
    expect(limiter.admit("a").allowed).toBe(false);
    expect(limiter.admit("a").allowed).toBe(false);
    expect(limiter.admit("b").allowed).toBe(true);
    advance(HOUR);
    expect(limiter.admit("a").allowed).toBe(false);
  });

  it("rounds Retry-After up to at least one second", () => {
    const { limiter, advance } = setup(1, 1000);
    limiter.admit("a");
    advance(HOUR - 1);
    expect(limiter.admit("a")).toEqual({
      allowed: false,
      retryAfterSeconds: 1,
    });
  });
});

describe("peek", () => {
  it("reports a refusal without counting anything", () => {
    const { limiter } = setup(1, 1000);
    expect(limiter.peek("a").allowed).toBe(true);
    expect(limiter.peek("a").allowed).toBe(true);
    limiter.admit("a");
    expect(limiter.peek("a").allowed).toBe(false);
    expect(limiter.peek("b").allowed).toBe(true);
  });
});
