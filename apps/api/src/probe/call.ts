import { HiggsfieldError } from "../higgsfield/errors.ts";
import type { HiggsfieldClient } from "../higgsfield/types.ts";
import type { ModelRequest } from "../higgsfield/models.ts";
import { downloadImage } from "./download.ts";
import type { DownloadMedia, DownloadOptions } from "./download.ts";

export type CallStage = "clear" | "render" | "video";

/** What every request carries; image models add an aspect ratio and a resolution. */
export type CallRequest = Pick<ModelRequest, "prompt" | "imageUrls">;

/** What a call needs of a model: its id and path, and how it builds the body. */
export type CallModel<R extends CallRequest> = {
  readonly id: string;
  readonly path: string;
  readonly buildBody: (request: R) => Record<string, unknown>;
};

export type CallStatus =
  | "completed"
  | "failed"
  | "nsfw"
  | "canceled"
  | "timeout"
  | "aborted"
  | "error"
  | "skipped";

/** One row of report.json. */
export type CallRecord = {
  readonly stage: CallStage;
  readonly model: string;
  readonly status: CallStatus;
  readonly requestId?: string;
  readonly durationMs: number;
  readonly error?: string;
  readonly correlationId?: string;
  readonly outputFile?: string;
  readonly outputSize?: { readonly width: number; readonly height: number };
  /** |output ratio / expected ratio - 1|; large values mean the paste-back distorts. */
  readonly aspectDeviation?: number;
  /** True when that deviation exceeded the tolerance and the paste-back cropped the result to fit. */
  readonly aspectAdjusted?: boolean;
};

export type CallOutcome = {
  readonly record: CallRecord;
  /** The downloaded result: the image, or the clip of a `video` call. */
  readonly image?: Buffer;
};

export type CallOptions = {
  /** What the result download expects; default `image`. */
  readonly media?: DownloadMedia;
};

const SUBMISSION_UNKNOWN =
  "The submission may still have reached Higgsfield and cannot be cancelled from here: check the dashboard for a billed job.";

export type CallDeps = {
  readonly client: HiggsfieldClient;
  readonly signal: AbortSignal;
  /** Request ids that were submitted and have no terminal state yet. */
  readonly openRequests: Set<string>;
  readonly newIdempotencyKey: () => string;
  readonly now?: () => number;
  readonly download?: (url: string, signal: AbortSignal) => Promise<Buffer>;
  readonly deadlineMs?: number;
  /** Options for the default download (host allowlist, resolver, limits); the signal is always the run's. */
  readonly downloadOptions?: Omit<DownloadOptions, "signal">;
};

function failure(
  error: unknown,
): Pick<CallRecord, "status" | "error"> & { correlationId?: string } {
  if (error instanceof HiggsfieldError) {
    return {
      status:
        error.kind === "timeout"
          ? "timeout"
          : error.kind === "aborted"
            ? "aborted"
            : "error",
      error: error.message,
      ...(error.correlationId === undefined
        ? {}
        : { correlationId: error.correlationId }),
    };
  }
  return {
    status: "error",
    error: error instanceof Error ? error.message : String(error),
  };
}

/**
 * Submits one request and waits for it. Never throws: every outcome, good or
 * bad, comes back as a record so that one failing model cannot stop the rest.
 */
export async function runModelCall<R extends CallRequest>(
  deps: CallDeps,
  stage: CallStage,
  model: CallModel<R>,
  request: R,
  options: CallOptions = {},
): Promise<CallOutcome> {
  const now = deps.now ?? Date.now;
  const download =
    deps.download ??
    ((url: string, signal: AbortSignal) =>
      downloadImage(url, {
        ...deps.downloadOptions,
        ...(options.media === undefined ? {} : { expect: options.media }),
        signal,
      }));
  const started = now();
  let requestId: string | undefined;
  let correlationId: string | undefined;
  const done = (
    fields: Omit<CallRecord, "stage" | "model" | "durationMs">,
  ): CallRecord => ({
    stage,
    model: model.id,
    durationMs: now() - started,
    ...(requestId === undefined ? {} : { requestId }),
    ...(correlationId === undefined ? {} : { correlationId }),
    ...fields,
  });
  if (deps.signal.aborted) {
    // Interrupted before this call started: do not spend money on it.
    return {
      record: done({
        status: "aborted",
        error: "Interrupted before submitting.",
      }),
    };
  }
  try {
    const submitted = await deps.client.submit(
      model.path,
      model.buildBody(request),
      {
        idempotencyKey: deps.newIdempotencyKey(),
        signal: deps.signal,
      },
    );
    requestId = submitted.request_id;
    correlationId = submitted.correlationId;
    deps.openRequests.add(requestId);
    const result = await deps.client.waitForResult(requestId, {
      signal: deps.signal,
      deadlineMs: deps.deadlineMs,
    });
    deps.openRequests.delete(requestId);
    if (result.status !== "completed") {
      return {
        record: done({
          status: result.status,
          ...(result.status === "failed" && result.error !== undefined
            ? { error: result.error }
            : {}),
        }),
      };
    }
    const url = result.imageUrls[0];
    if (url === undefined) throw new Error("Completed without an image URL");
    const image = await download(url, deps.signal);
    return { record: done({ status: "completed" }), image };
  } catch (error) {
    // Unless a terminal state was seen, the id stays in `openRequests`, so the caller can cancel it.
    const failed = failure(error);
    // Without an id nothing can be cancelled, yet the job may exist.
    const unknownOutcome =
      requestId === undefined &&
      error instanceof HiggsfieldError &&
      (error.kind === "aborted" || error.kind === "network");
    return {
      record: done(
        unknownOutcome
          ? {
              ...failed,
              error: `${failed.error ?? ""} ${SUBMISSION_UNKNOWN}`.trim(),
            }
          : failed,
      ),
    };
  }
}
