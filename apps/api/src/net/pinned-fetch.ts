import { request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";
import { isNonPublicAddress } from "./address.ts";
import { PublicHostError, type ResolveHost } from "./public-host.ts";

/** Statuses a `Response` must be built without a body for. */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/**
 * A `lookup` for `node:https` that resolves the name itself, refuses it unless
 * every answer is public, and hands the socket exactly one of those addresses.
 * The check and the connection use the same answer, so a DNS answer that
 * changes in between (rebinding) has no effect.
 */
export function pinnedLookup(resolve: ResolveHost): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        const address = addresses[0];
        if (address === undefined || addresses.some(isNonPublicAddress)) {
          callback(
            new PublicHostError(
              "The host does not resolve to a public address",
              "refused",
            ),
            "",
            0,
          );
          return;
        }
        const family = isIP(address);
        if (options.all === true) callback(null, [{ address, family }]);
        else callback(null, address, family);
      },
      (error: unknown) => {
        callback(error as NodeJS.ErrnoException, "", 0);
      },
    );
  };
}

/**
 * A `fetch` for what the upload needs (https, a method, headers, a byte body,
 * a signal; redirects are not followed, a 3xx comes back as it is) whose
 * connection is pinned by `pinnedLookup`. Node's own `fetch` cannot be pinned
 * without the `undici` package, which is not a dependency. The TLS name stays
 * the host name, so the certificate is still checked against it.
 */
export function createPinnedFetch(resolve: ResolveHost): typeof fetch {
  const lookup = pinnedLookup(resolve);
  return (input, init) =>
    new Promise<Response>((done, fail) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, name) => {
        headers[name] = value;
      });
      const req = request(
        url,
        {
          method: init?.method ?? "GET",
          headers,
          lookup,
          agent: false,
          ...(init?.signal ? { signal: init.signal } : {}),
        },
        (res) => {
          const responseHeaders = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            for (const one of Array.isArray(value) ? value : [value]) {
              if (one !== undefined) responseHeaders.append(name, one);
            }
          }
          const status = res.statusCode ?? 0;
          if (NULL_BODY_STATUSES.has(status)) res.resume();
          done(
            new Response(
              NULL_BODY_STATUSES.has(status)
                ? null
                : (Readable.toWeb(res) as ReadableStream<Uint8Array>),
              { status, headers: responseHeaders },
            ),
          );
        },
      );
      req.on("error", fail);
      req.end(init?.body as Uint8Array | undefined);
    });
}
