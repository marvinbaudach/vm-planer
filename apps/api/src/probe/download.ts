import { HiggsfieldError, truncateUpstream } from "../higgsfield/errors.ts";
import { assertPublicHost, systemResolve } from "../net/public-host.ts";
import type { ResolveHost } from "../net/public-host.ts";

const BYTES_PER_MEGABYTE = 1024 * 1024;
const MS_PER_SECOND = 1_000;

/** Result images are a few megabytes; this is generous. */
export const MAX_DOWNLOAD_BYTES = 20 * BYTES_PER_MEGABYTE;
/** A five-second clip is about 4 MB (probe of 27 Nov 2026); this is generous. */
export const MAX_VIDEO_DOWNLOAD_BYTES = 50 * BYTES_PER_MEGABYTE;
export const DOWNLOAD_TIMEOUT_MS = 60_000;
/**
 * Hosts a result image may be fetched from (a host or any of its subdomains).
 * Empty would mean every host is accepted. The entry is the host seen in the
 * live run of clearing; add further hosts as they are observed.
 */
export const ALLOWED_RESULT_HOSTS: readonly string[] = [
  "d3u0tzju9qaucj.cloudfront.net",
];

const REDIRECTED = "The result URL redirected, which is not followed";
/** What undici puts into the `cause` of the "fetch failed" it throws for `redirect: "error"`. */
const UNDICI_REDIRECT_CAUSE = "unexpected redirect";

const HTTP_REDIRECT_MIN = 300;
const HTTP_REDIRECT_MAX = 399;

/** What a download expects: any `image/*` (default), or a `video/mp4` clip. */
export type DownloadMedia = "image" | "video";

const VIDEO_TYPE = "video/mp4";

export type DownloadOptions = {
  /** The caller's signal, e.g. Ctrl-C. */
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  /** Default: `MAX_DOWNLOAD_BYTES`, or `MAX_VIDEO_DOWNLOAD_BYTES` for a video. */
  readonly maxBytes?: number;
  /** Default `image`; the content type and the default cap follow it. */
  readonly expect?: DownloadMedia;
  readonly allowedHosts?: readonly string[];
  readonly fetch?: typeof fetch;
  readonly resolveHost?: ResolveHost;
};

function hostAllowed(host: string, allowed: readonly string[]): boolean {
  return (
    allowed.length === 0 ||
    allowed.some((entry) => host === entry || host.endsWith(`.${entry}`))
  );
}

function parseResultUrl(raw: string, allowedHosts: readonly string[]): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("The result URL is not a valid URL");
  }
  if (url.protocol !== "https:") {
    throw new Error("The result URL must use https");
  }
  if (!hostAllowed(url.hostname, allowedHosts)) {
    throw new Error(
      `The result host ${truncateUpstream(url.hostname)} is not an allowed host`,
    );
  }
  return url;
}

/**
 * With `redirect: "error"` undici throws a bare `TypeError("fetch failed")`
 * for a redirect and for every network failure alike. Its `cause` tells them
 * apart; when it does not say "redirect", nothing more is claimed than that
 * the address may have redirected.
 */
function explainFetchFailure(error: unknown): unknown {
  if (!(error instanceof TypeError) || error.message !== "fetch failed") {
    return error;
  }
  const cause = error.cause;
  if (cause instanceof Error && cause.message === UNDICI_REDIRECT_CAUSE) {
    return new Error(REDIRECTED, { cause: error });
  }
  const detail =
    cause instanceof Error ? ` (${truncateUpstream(cause.message)})` : "";
  return new Error(
    `The result address redirected or could not be fetched${detail}`,
    { cause: error },
  );
}

/** Gives up on a response that is about to be refused: its body would otherwise stay open. */
async function refuse(response: Response, message: string): Promise<never> {
  await response.body?.cancel().catch(() => undefined);
  throw new Error(message);
}

async function readCapped(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  const declared = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return refuse(
      response,
      `The result is larger than ${String(maxBytes)} bytes (Content-Length says ${String(declared)})`,
    );
  }
  if (response.body === null) throw new Error("The result has no body");
  const reader: ReadableStreamDefaultReader<Uint8Array> =
    response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw new Error(`The result is larger than ${String(maxBytes)} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Downloads a result image, or a clip when `expect` is `video`. The URL comes
 * from the service's answer, so it is not trusted: https only, optionally a
 * known host, no redirects, the expected content type, a size cap, a timeout
 * and the caller's abort signal.
 */
export async function downloadImage(
  url: string,
  options: DownloadOptions = {},
): Promise<Buffer> {
  const timeoutMs = options.timeoutMs ?? DOWNLOAD_TIMEOUT_MS;
  const expect = options.expect ?? "image";
  const maxBytes =
    options.maxBytes ??
    (expect === "video" ? MAX_VIDEO_DOWNLOAD_BYTES : MAX_DOWNLOAD_BYTES);
  const doFetch = options.fetch ?? fetch;
  const target = parseResultUrl(
    url,
    options.allowedHosts ?? ALLOWED_RESULT_HOSTS,
  );
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal =
    options.signal === undefined
      ? timeout
      : AbortSignal.any([options.signal, timeout]);
  try {
    await assertPublicHost(
      target.hostname,
      options.resolveHost ?? systemResolve,
      signal,
      "result host",
    );
    const response = await doFetch(target, { signal, redirect: "error" });
    if (
      response.redirected ||
      (response.status >= HTTP_REDIRECT_MIN &&
        response.status <= HTTP_REDIRECT_MAX)
    ) {
      return await refuse(response, REDIRECTED);
    }
    if (!response.ok) {
      return await refuse(
        response,
        `Downloading the result failed with HTTP ${String(response.status)}`,
      );
    }
    const contentType = (response.headers.get("Content-Type") ?? "")
      .split(";")[0]
      ?.trim()
      .toLowerCase();
    const typeFits =
      contentType !== undefined &&
      (expect === "video"
        ? contentType === VIDEO_TYPE
        : contentType.startsWith("image/"));
    if (!typeFits) {
      return await refuse(
        response,
        `The result is not ${expect === "video" ? "an mp4 clip" : "an image"} (content type "${truncateUpstream(contentType ?? "")}")`,
      );
    }
    return await readCapped(response, maxBytes);
  } catch (error) {
    if (options.signal?.aborted === true) {
      throw new HiggsfieldError("Download aborted by the caller.", {
        kind: "aborted",
      });
    }
    if (timeout.aborted) {
      throw new HiggsfieldError(
        `Downloading the result timed out after ${String(timeoutMs / MS_PER_SECOND)} s.`,
        { kind: "timeout" },
      );
    }
    throw explainFetchFailure(error);
  }
}
