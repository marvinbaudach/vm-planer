import type { ZodType } from "zod";
import { assertApiKey, resolveBaseUrl } from "./config.ts";
import { createPinnedFetch } from "../net/pinned-fetch.ts";
import {
  PublicHostError,
  assertPublicHost,
  systemResolve,
} from "../net/public-host.ts";
import { HiggsfieldError, truncateUpstream } from "./errors.ts";
import {
  ErrorBodySchema,
  StatusResponseSchema,
  SubmitResponseSchema,
  UploadUrlResponseSchema,
} from "./types.ts";
import type {
  CancelOutcome,
  HiggsfieldClient,
  HiggsfieldClientConfig,
  HiggsfieldResult,
  StatusResponse,
  WaitOptions,
} from "./types.ts";

const DEFAULT_DEADLINE_MS = 180_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_UPLOAD_TIMEOUT_MS = 120_000;
const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_MAX_POLL_INTERVAL_MS = 10_000;
const DEFAULT_MAX_CONSECUTIVE_FAILURES = 5;
const POLL_BACKOFF_FACTOR = 1.5;
const MS_PER_SECOND = 1_000;
const HTTP_ACCEPTED = 202;
const HTTP_BAD_REQUEST = 400;
/** The one status request made after the deadline: a job that finished during the last pause is still collected. */
const FINAL_POLL_TIMEOUT_MS = 3_000;
/** The most of an API or upload-host answer that is read: these are small JSON or error bodies. */
const MAX_BODY_BYTES = 1_000_000;

function abortedError(cause?: unknown): HiggsfieldError {
  return new HiggsfieldError("Request aborted by the caller.", {
    kind: "aborted",
    cause,
  });
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(abortedError());
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortedError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (value === null) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

function describeDetail(detail: unknown): string {
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  return truncateUpstream(text);
}

function correlationOf(response: Response): string | undefined {
  return response.headers.get("X-Correlation-ID") ?? undefined;
}

/**
 * The reason behind a failed fetch, unless it is a header-validation
 * `TypeError`: those quote the offending header value, which here is the API
 * key. Undici wraps genuine network failures in a `TypeError` too, but puts
 * the real reason into its own `cause`, so that is what is kept.
 */
function safeCause(cause: unknown): unknown {
  return cause instanceof TypeError ? cause.cause : cause;
}

/**
 * The body as text, read through a stream and cut off once it passes
 * `MAX_BODY_BYTES`: the rest is cancelled, never buffered. `truncated` says so.
 */
async function readCappedText(
  response: Response,
): Promise<{ text: string; truncated: boolean }> {
  if (response.body === null) return { text: "", truncated: false };
  const reader: ReadableStreamDefaultReader<Uint8Array> =
    response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BODY_BYTES) {
      await reader.cancel();
      return { text: Buffer.concat(chunks).toString("utf8"), truncated: true };
    }
    chunks.push(value);
  }
  return { text: Buffer.concat(chunks).toString("utf8"), truncated: false };
}

async function httpError(response: Response): Promise<HiggsfieldError> {
  let message = `Higgsfield answered HTTP ${String(response.status)}.`;
  // A body that cannot be read propagates: the caller classifies it like a failed fetch.
  // A body past the cap is cut off: the JSON no longer parses, the status line has to do.
  const { text } = await readCappedText(response);
  try {
    const parsed = ErrorBodySchema.safeParse(JSON.parse(text));
    if (parsed.success && parsed.data.detail !== undefined) {
      message = `Higgsfield answered HTTP ${String(response.status)}: ${describeDetail(parsed.data.detail)}`;
    }
  } catch {
    // Not JSON: the status line alone has to do.
  }
  return new HiggsfieldError(message, {
    kind: "http",
    status: response.status,
    correlationId: correlationOf(response),
    retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
  });
}

async function readJson<T>(
  response: Response,
  schema: ZodType<T>,
  what: string,
): Promise<T> {
  const correlationId = correlationOf(response);
  const { text, truncated } = await readCappedText(response);
  if (truncated) {
    throw new HiggsfieldError(
      `Higgsfield sent a body for ${what} that is larger than ${String(MAX_BODY_BYTES)} bytes.`,
      { kind: "invalid-response", status: response.status, correlationId },
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (cause) {
    throw new HiggsfieldError(`Higgsfield sent invalid JSON for ${what}.`, {
      kind: "invalid-response",
      status: response.status,
      correlationId,
      cause,
    });
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HiggsfieldError(
      `Higgsfield sent an unexpected body for ${what}: ${truncateUpstream(parsed.error.message)}`,
      {
        kind: "invalid-response",
        status: response.status,
        correlationId,
        cause: parsed.error,
      },
    );
  }
  return parsed.data;
}

function toResult(
  requestId: string,
  status: StatusResponse,
): HiggsfieldResult | undefined {
  switch (status.status) {
    case "completed": {
      const images = (status.images ?? []).map((image) => image.url);
      const imageUrls =
        images.length === 0 && status.video !== undefined
          ? [status.video.url]
          : images;
      if (imageUrls.length === 0) {
        throw new HiggsfieldError(
          "Higgsfield reported completed without any image or video.",
          {
            kind: "invalid-response",
          },
        );
      }
      return { status: "completed", requestId, imageUrls };
    }
    case "failed":
      return {
        status: "failed",
        requestId,
        error:
          status.error === null || status.error === undefined
            ? undefined
            : truncateUpstream(status.error),
      };
    case "nsfw":
      return { status: "nsfw", requestId };
    case "canceled":
      return { status: "canceled", requestId };
    case "queued":
    case "in_progress":
      return undefined;
  }
}

type Limits = {
  /** The caller's signal; undefined for calls that must outlive it, such as `cancel`. */
  readonly signal?: AbortSignal;
  readonly timeoutMs: number;
};

export function createHiggsfieldClient(
  config: HiggsfieldClientConfig,
): HiggsfieldClient {
  assertApiKey(config.apiKey);
  const doFetch = config.fetch ?? fetch;
  const baseUrl = resolveBaseUrl(config.baseUrl);
  const sleep = config.sleep ?? defaultSleep;
  const resolveHost = config.resolveHost ?? systemResolve;
  const now = config.now ?? Date.now;
  const requestTimeoutMs =
    config.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const uploadTimeoutMs = config.uploadTimeoutMs ?? DEFAULT_UPLOAD_TIMEOUT_MS;
  const authHeaders = {
    Authorization: `Key ${config.apiKey}`,
    "Content-Type": "application/json",
  };

  /**
   * One request, bounded by the caller's signal and a timeout. `read` turns the
   * response into the result; whatever it throws that is not already a
   * `HiggsfieldError` (a failed fetch, a body that could not be read) is
   * classified here: aborted by the caller, timed out, or a network error.
   * `before` runs first, under the same signal (a check of the target host).
   * `send` replaces the fetch for this one request.
   */
  const exchange = async <T>(
    url: string,
    init: RequestInit,
    limits: Limits,
    read: (response: Response) => Promise<T>,
    before?: (signal: AbortSignal) => Promise<void>,
    send: typeof fetch = doFetch,
  ): Promise<T> => {
    const timeout = AbortSignal.timeout(limits.timeoutMs);
    const signal =
      limits.signal === undefined
        ? timeout
        : AbortSignal.any([limits.signal, timeout]);
    try {
      await before?.(signal);
      return await read(await send(url, { ...init, signal }));
    } catch (error) {
      if (error instanceof HiggsfieldError) throw error;
      if (limits.signal?.aborted === true) throw abortedError(safeCause(error));
      if (timeout.aborted) {
        throw new HiggsfieldError(
          `Higgsfield did not answer within ${String(limits.timeoutMs / MS_PER_SECOND)} s.`,
          { kind: "network" },
        );
      }
      if (error instanceof PublicHostError) {
        throw new HiggsfieldError(error.message, {
          kind: error.failure === "refused" ? "invalid-response" : "network",
        });
      }
      throw new HiggsfieldError("Could not reach Higgsfield.", {
        kind: "network",
        cause: safeCause(error),
      });
    }
  };

  const api = <T>(
    method: "GET" | "POST",
    path: string,
    limits: Limits,
    read: (response: Response) => Promise<T>,
    extra: { headers?: Record<string, string>; body?: string } = {},
  ): Promise<T> =>
    exchange(
      `${baseUrl}/${path.replace(/^\/+/, "")}`,
      {
        method,
        body: extra.body,
        headers: { ...authHeaders, ...extra.headers },
      },
      limits,
      read,
    );

  const uploadImage: HiggsfieldClient["uploadImage"] = async (
    bytes,
    contentType,
    signal,
  ) => {
    const target = await api(
      "POST",
      "files/generate-upload-url",
      { signal, timeoutMs: requestTimeoutMs },
      async (slot) => {
        if (!slot.ok) throw await httpError(slot);
        return readJson(slot, UploadUrlResponseSchema, "the upload slot");
      },
      { body: JSON.stringify({ content_type: contentType }) },
    );
    // The storage host is not Higgsfield: only the headers it handed out go
    // along, a redirect would move them (and the image) to yet another host,
    // and the host has to be a public one, like the host of a download.
    const uploadHost = new URL(target.upload_url).hostname;
    await exchange(
      target.upload_url,
      {
        method: "PUT",
        headers: target.upload_headers,
        body: bytes as Uint8Array<ArrayBuffer>,
        redirect: "error",
      },
      { signal, timeoutMs: uploadTimeoutMs },
      async (put) => {
        if (!put.ok) throw await httpError(put);
      },
      (checkSignal) =>
        assertPublicHost(uploadHost, resolveHost, checkSignal, "upload host"),
      // The connection is pinned to the address that passes the check.
      config.fetch ?? createPinnedFetch(resolveHost),
    );
    return target.public_url;
  };

  const submit: HiggsfieldClient["submit"] = async (modelPath, body, options) =>
    api(
      "POST",
      modelPath,
      { signal: options.signal, timeoutMs: requestTimeoutMs },
      async (response) => {
        if (!response.ok) throw await httpError(response);
        const parsed = await readJson(
          response,
          SubmitResponseSchema,
          "the submission",
        );
        return { ...parsed, correlationId: correlationOf(response) };
      },
      {
        headers: { "Idempotency-Key": options.idempotencyKey },
        body: JSON.stringify(body),
      },
    );

  const fetchStatus = (
    requestId: string,
    limits: Limits,
  ): Promise<StatusResponse> =>
    api(
      "GET",
      `requests/${encodeURIComponent(requestId)}/status`,
      limits,
      async (response) => {
        if (!response.ok) throw await httpError(response);
        return readJson(response, StatusResponseSchema, "the status");
      },
    );

  const getStatus: HiggsfieldClient["getStatus"] = (requestId, signal) =>
    fetchStatus(requestId, { signal, timeoutMs: requestTimeoutMs });

  // No caller signal on purpose: this runs on Ctrl-C, after that signal has fired.
  const cancel: HiggsfieldClient["cancel"] = (requestId) =>
    api(
      "POST",
      `requests/${encodeURIComponent(requestId)}/cancel`,
      { timeoutMs: requestTimeoutMs },
      async (response): Promise<CancelOutcome> => {
        if (response.status === HTTP_ACCEPTED) return "accepted";
        if (response.status === HTTP_BAD_REQUEST) return "too-late";
        throw await httpError(response);
      },
    );

  const waitForResult: HiggsfieldClient["waitForResult"] = async (
    requestId,
    options: WaitOptions = {},
  ) => {
    const { signal } = options;
    const deadline = now() + (options.deadlineMs ?? DEFAULT_DEADLINE_MS);
    const maxInterval =
      options.maxPollIntervalMs ?? DEFAULT_MAX_POLL_INTERVAL_MS;
    const maxFailures =
      options.maxConsecutiveFailures ?? DEFAULT_MAX_CONSECUTIVE_FAILURES;
    let interval = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    let failures = 0;

    const timedOut = (cause?: unknown): HiggsfieldError =>
      new HiggsfieldError(`No result for ${requestId} before the deadline.`, {
        kind: "timeout",
        cause,
      });

    for (;;) {
      if (signal?.aborted === true) throw abortedError();
      let pause = interval;
      const before = deadline - now();
      // Past the deadline there is exactly one more poll, with a budget of its own.
      const finalPoll = before <= 0;
      try {
        // A hung poll must not outlive the deadline: bound it by what is left.
        const timeoutMs = finalPoll
          ? Math.min(requestTimeoutMs, FINAL_POLL_TIMEOUT_MS)
          : Math.min(requestTimeoutMs, before);
        const result = toResult(
          requestId,
          await fetchStatus(requestId, { signal, timeoutMs }),
        );
        if (result !== undefined) return result;
        failures = 0;
      } catch (error) {
        if (finalPoll) {
          // A final poll that cannot be answered means no result, not a network problem.
          throw error instanceof HiggsfieldError && error.retryable
            ? timedOut(error)
            : error;
        }
        failures += 1;
        if (
          !(error instanceof HiggsfieldError) ||
          !error.retryable ||
          failures > maxFailures
        ) {
          throw error;
        }
        if (error.retryAfterSeconds !== undefined) {
          pause = Math.max(pause, error.retryAfterSeconds * MS_PER_SECOND);
        }
      }
      if (finalPoll) throw timedOut();
      const remaining = deadline - now();
      // Out of time: the next round is the final poll, without another sleep.
      if (remaining <= 0) continue;
      try {
        await sleep(Math.min(pause, remaining), signal);
      } catch (error) {
        // TypeScript narrowed `signal.aborted` to false above, but it can flip while we sleep.
        if (isAborted(signal)) throw abortedError(error);
        throw error;
      }
      interval = Math.min(interval * POLL_BACKOFF_FACTOR, maxInterval);
    }
  };

  return { uploadImage, submit, getStatus, cancel, waitForResult };
}
