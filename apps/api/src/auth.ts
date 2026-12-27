import { createHash, timingSafeEqual } from "node:crypto";
import { ACCESS_COOKIE_NAME } from "@vm-planner/core";
import { getCookie } from "hono/cookie";
import type { Context, MiddlewareHandler } from "hono";
import type { ClientIpResolver } from "./client-ip.ts";
import { ApiError, errorBody } from "./errors.ts";
import type { RateLimiter } from "./rate-limit.ts";

/** Wrong tokens one address may try per hour; right ones are never counted. */
export const ACCESS_FAILURES_PER_IP_HOURLY = 20;

/** Where failed token checks are counted, and whose address they are counted for. */
export type AccessGuard = {
  readonly limiter: RateLimiter;
  readonly resolveIp: ClientIpResolver;
};

/**
 * `tokenMatches` for a request: refuses with `rate_limited` once the address
 * has used up its failures (before comparing, so a right guess past the limit
 * tells nothing), and counts a wrong token as one. An absent token is no guess.
 */
export function checkAccessToken(
  guard: AccessGuard,
  c: Context,
  expected: string,
  candidate: string | undefined,
): boolean {
  const ip = guard.resolveIp(c);
  const blocked = guard.limiter.peek(ip);
  if (!blocked.allowed) {
    throw new ApiError(
      "rate_limited",
      "Too many wrong access tokens.",
      blocked.retryAfterSeconds,
    );
  }
  if (candidate === undefined) return false;
  if (tokenMatches(expected, candidate)) return true;
  guard.limiter.admit(ip);
  return false;
}

const digest = (value: string): Buffer =>
  createHash("sha256").update(value).digest();

/**
 * Compares sha256 digests, so the comparison takes the same time whatever the
 * candidate's length or content.
 */
export function tokenMatches(
  expected: string,
  candidate: string | undefined,
): boolean {
  if (candidate === undefined) return false;
  return timingSafeEqual(digest(expected), digest(candidate));
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const HTTP_FORBIDDEN = 403;

/** The host of an `Origin` header; `undefined` for an opaque origin (`null`) or garbage. */
function originHost(origin: string): string | undefined {
  try {
    return new URL(origin).host;
  } catch {
    return undefined;
  }
}

/**
 * Whether a state-changing request comes from another origin than the page it
 * is sent to. The cookie is only `SameSite=Lax`, which does not separate
 * sibling subdomains. Requests that carry neither header (curl, scripts) pass.
 */
function isCrossSite(c: Context): boolean {
  if (SAFE_METHODS.has(c.req.method)) return false;
  const site = c.req.header("Sec-Fetch-Site");
  // The browser sets it and a page cannot forge it. It decides alone: a dev proxy
  // (Vite) rewrites `Host`, so `Origin` and `Host` differ on a same-origin request.
  if (site !== undefined) return site !== "same-origin";
  const origin = c.req.header("Origin");
  return origin !== undefined && originHost(origin) !== c.req.header("Host");
}

/**
 * Rejects requests without a valid access cookie with 401 (429 after too many
 * wrong ones from one address), and cross-site state-changing requests with 403.
 */
export function requireAccess(
  expectedToken: string,
  guard: AccessGuard,
): MiddlewareHandler {
  return async (c, next) => {
    const cookie = getCookie(c, ACCESS_COOKIE_NAME);
    if (!checkAccessToken(guard, c, expectedToken, cookie)) {
      throw new ApiError("unauthorized", "Access by link only.");
    }
    if (isCrossSite(c)) {
      return c.json(
        errorBody("unauthorized", "Cross-site requests are refused."),
        HTTP_FORBIDDEN,
      );
    }
    await next();
  };
}
