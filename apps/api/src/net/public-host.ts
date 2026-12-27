import { lookup } from "node:dns/promises";
import { isLocalOrLiteralHost, isNonPublicAddress } from "./address.ts";

/** Resolves a host to all its addresses; injectable so tests stay off the network. */
export type ResolveHost = (host: string) => Promise<readonly string[]>;

export async function systemResolve(host: string): Promise<readonly string[]> {
  const found = await lookup(host, { all: true });
  return found.map((entry) => entry.address);
}

/** `refused`: the host is not public. `unresolved`: it could not be looked up (or the lookup was abandoned). */
export type PublicHostFailure = "refused" | "unresolved";

export class PublicHostError extends Error {
  readonly failure: PublicHostFailure;

  constructor(message: string, failure: PublicHostFailure) {
    super(message);
    this.name = "PublicHostError";
    this.failure = failure;
  }
}

/** `promise`, or a rejection as soon as `signal` aborts: a resolver cannot be cancelled, but it can be abandoned. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(new Error("aborted"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", onAbort);
    });
  });
}

/**
 * The floor under every address that comes out of an answer from the
 * service, allowlist or not: no IP literals, no local names, and no host that
 * resolves to a loopback, private, link-local, unique-local or unspecified
 * address. `what` names the host in the error ("result host", "upload host").
 *
 * This check alone does not pin the connection: a plain `fetch` resolves the
 * name again, so a rebinding DNS answer could slip through. The upload to the
 * storage host therefore also goes through `createPinnedFetch`
 * (`pinned-fetch.ts`). The result download still uses plain `fetch`, behind
 * its host allowlist.
 */
export async function assertPublicHost(
  host: string,
  resolve: ResolveHost,
  signal: AbortSignal,
  what: string,
): Promise<void> {
  if (isLocalOrLiteralHost(host)) {
    throw new PublicHostError(
      `The ${what} must be a public host name`,
      "refused",
    );
  }
  let addresses: readonly string[];
  try {
    addresses = await untilAborted(resolve(host), signal);
  } catch {
    throw new PublicHostError(
      `The ${what} could not be resolved`,
      "unresolved",
    );
  }
  if (addresses.length === 0 || addresses.some(isNonPublicAddress)) {
    throw new PublicHostError(
      `The ${what} does not resolve to a public address`,
      "refused",
    );
  }
}
