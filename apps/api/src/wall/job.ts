import { HiggsfieldError } from "../higgsfield/errors.ts";
import type { HiggsfieldClient } from "../higgsfield/types.ts";
import { WallError } from "./errors.ts";

/** One status request and nothing more: `waitForResult` with no time left makes exactly one poll. */
const ASK_ONCE_MS = 0;

/** How a model job stands, as one status request finds it. */
export type JobState =
  | { readonly state: "pending" }
  | { readonly state: "ready"; readonly url: string }
  | {
      readonly state: "failed";
      readonly code: "content_rejected" | "model_failed";
    };

/**
 * Asks once how the job stands. `pending` is "not yet": queued, in progress, or a status that
 * could not be read right now (the job is paid, a blip must not lose it). A nsfw result is
 * `content_rejected`; every other end, and every upstream error that will not mend, is
 * `model_failed`. A finished job answers the result's url.
 */
export async function askOnce(
  client: Pick<HiggsfieldClient, "waitForResult">,
  jobId: string,
  signal: AbortSignal,
): Promise<JobState> {
  let result;
  try {
    result = await client.waitForResult(jobId, {
      signal,
      deadlineMs: ASK_ONCE_MS,
    });
  } catch (error) {
    // Still running and a retryable failure both surface as a timeout.
    if (error instanceof HiggsfieldError && error.kind === "timeout") {
      return { state: "pending" };
    }
    return { state: "failed", code: "model_failed" };
  }
  if (result.status === "nsfw") {
    return { state: "failed", code: "content_rejected" };
  }
  const url = result.status === "completed" ? result.imageUrls[0] : undefined;
  return url === undefined
    ? { state: "failed", code: "model_failed" }
    : { state: "ready", url };
}

/** The error a job state that is `failed` stands for. */
export function failureOf(state: {
  readonly code: "content_rejected" | "model_failed";
}): WallError {
  return state.code === "content_rejected"
    ? new WallError("content_rejected", "The image service rejected the photo.")
    : new WallError("model_failed", "The image service failed.");
}

/** An upload that did not answer in time is `model_timeout`, any other failure `model_failed`. */
export function uploadFailure(error: unknown): WallError {
  return error instanceof HiggsfieldError && error.kind === "timeout"
    ? new WallError(
        "model_timeout",
        "The image service did not answer in time.",
        { cause: error },
      )
    : new WallError("model_failed", "The image service failed.", {
        cause: error,
      });
}

/** A submit that did not answer (the client's own request timeout is a `network` error) is `model_timeout`. */
export function submitFailure(error: unknown): WallError {
  const unanswered =
    error instanceof HiggsfieldError &&
    (error.kind === "network" || error.kind === "timeout");
  return unanswered
    ? new WallError(
        "model_timeout",
        "The image service did not answer in time.",
        { cause: error },
      )
    : new WallError("model_failed", "The image service failed.", {
        cause: error,
      });
}

/** Cancels the job. Higgsfield only stops queued jobs; whatever goes wrong here is swallowed. */
export async function cancelJob(
  jobId: string,
  client: Pick<HiggsfieldClient, "cancel">,
): Promise<void> {
  try {
    await client.cancel(jobId);
  } catch {
    // Best effort: a job that cannot be cancelled runs on and is billed.
  }
}

/** The job is paid for as soon as it exists: an aborted request must not submit one. */
export function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new WallError("model_failed", "The request was aborted.");
  }
}
