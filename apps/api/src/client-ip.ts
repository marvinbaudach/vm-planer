import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

/** Shared bucket for requests whose address cannot be determined. */
export const UNKNOWN_CLIENT = "unknown";

export type ClientIpResolver = (c: Context) => string;

function socketAddress(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    // No socket behind the request, as under `app.request()` in tests.
    return undefined;
  }
}

function lastForwardedFor(c: Context): string | undefined {
  const header = c.req.header("X-Forwarded-For");
  if (header === undefined) return undefined;
  const last = header.split(",").at(-1)?.trim();
  return last === undefined || last === "" ? undefined : last;
}

/**
 * With `trustProxy` the client is the last `X-Forwarded-For` entry, the one
 * the single trusted proxy appended itself; earlier entries are client
 * supplied and ignored. Without it only the socket address counts, so the
 * header cannot be used to dodge the rate limit.
 */
export function createClientIpResolver(trustProxy: boolean): ClientIpResolver {
  return (c) =>
    (trustProxy ? lastForwardedFor(c) : undefined) ??
    socketAddress(c) ??
    UNKNOWN_CLIENT;
}
