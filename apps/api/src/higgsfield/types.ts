import { z } from "zod";
import type { ResolveHost } from "../net/public-host.ts";

export const SubmitResponseSchema = z.object({
  status: z.string(),
  request_id: z.string().min(1),
  status_url: z.string().optional(),
  cancel_url: z.string().optional(),
});

export const UploadUrlResponseSchema = z.object({
  public_url: z.url(),
  // The bytes go to this host: never over plain http.
  upload_url: z.url({ protocol: /^https$/ }),
  content_type: z.string().optional(),
  upload_headers: z.record(z.string(), z.string()).default({}),
});

export const REQUEST_STATUSES = [
  "queued",
  "in_progress",
  "completed",
  "failed",
  "nsfw",
  "canceled",
] as const;

export const StatusResponseSchema = z.object({
  status: z.enum(REQUEST_STATUSES),
  images: z.array(z.object({ url: z.url() })).optional(),
  /** The answer of a video model: one clip instead of images. */
  video: z.object({ url: z.url() }).optional(),
  error: z.string().nullish(),
});

export const ErrorBodySchema = z.object({ detail: z.unknown() });

/** The submission answer plus the `X-Correlation-ID` header, which support asks for. */
export type Submission = SubmitResponse & {
  readonly correlationId: string | undefined;
};

export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type SubmitResponse = z.infer<typeof SubmitResponseSchema>;
export type StatusResponse = z.infer<typeof StatusResponseSchema>;

/** `too-late` is the 400 answer: the job already started and cannot be stopped. */
export type CancelOutcome = "accepted" | "too-late";

/** The terminal states of a request. Reaching a deadline throws instead. */
export type HiggsfieldResult =
  | {
      readonly status: "completed";
      readonly requestId: string;
      /** The result urls: the images, or the one clip of a video model. */
      readonly imageUrls: readonly string[];
    }
  | {
      readonly status: "failed";
      readonly requestId: string;
      readonly error: string | undefined;
    }
  | { readonly status: "nsfw"; readonly requestId: string }
  | { readonly status: "canceled"; readonly requestId: string };

export type WaitOptions = {
  readonly signal?: AbortSignal;
  /**
   * Give up after this many milliseconds (default 180 000). A job that finishes
   * meanwhile is still collected: one last status request follows the deadline.
   */
  readonly deadlineMs?: number;
  /** First polling interval; it grows by half each round up to `maxPollIntervalMs`. */
  readonly pollIntervalMs?: number;
  readonly maxPollIntervalMs?: number;
  /** Consecutive retryable failures tolerated before the error is thrown. */
  readonly maxConsecutiveFailures?: number;
};

export type SubmitOptions = {
  readonly idempotencyKey: string;
  /** Aborts the submission. A submission cut off midway may still have started a job. */
  readonly signal?: AbortSignal;
};

export type HiggsfieldFetch = typeof fetch;

export type HiggsfieldClientConfig = {
  /**
   * Sent verbatim as `Authorization: Key <apiKey>`. Must be printable ASCII
   * without whitespace; creating the client throws `HiggsfieldConfigError` otherwise.
   */
  readonly apiKey: string;
  readonly fetch?: HiggsfieldFetch;
  /** `https:` only, except `localhost` and `127.0.0.1`. Empty counts as unset. */
  readonly baseUrl?: string;
  /** Per request to the API, JSON calls and polls (default 30 000). */
  readonly requestTimeoutMs?: number;
  /** Per upload to the storage host (default 120 000). */
  readonly uploadTimeoutMs?: number;
  /** Injectable for tests; must reject when the signal aborts. */
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  readonly now?: () => number;
  /** Looks up the upload host before the PUT; injectable so tests stay off the network. */
  readonly resolveHost?: ResolveHost;
};

export type HiggsfieldClient = {
  uploadImage(
    bytes: Uint8Array,
    contentType: string,
    signal?: AbortSignal,
  ): Promise<string>;
  submit(
    modelPath: string,
    body: Readonly<Record<string, unknown>>,
    options: SubmitOptions,
  ): Promise<Submission>;
  getStatus(requestId: string, signal?: AbortSignal): Promise<StatusResponse>;
  /** Takes no signal: it has to work after the caller's signal has fired. */
  cancel(requestId: string): Promise<CancelOutcome>;
  waitForResult(
    requestId: string,
    options?: WaitOptions,
  ): Promise<HiggsfieldResult>;
};
