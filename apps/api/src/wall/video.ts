import type { Foreground } from "@vm-planner/wall";
import { HiggsfieldError } from "../higgsfield/errors.ts";
import { VIDEO_MODELS } from "../higgsfield/models.ts";
import type { HiggsfieldClient } from "../higgsfield/types.ts";
import { downloadImage, type DownloadOptions } from "../probe/download.ts";
import { MAX_VIDEO_BYTES, VIDEO_MODEL } from "./config.ts";
import { WallError } from "./errors.ts";
import { uploadFailure } from "./render.ts";
import { videoPrompt } from "./video-prompt.ts";

const PNG = "image/png";

/** One status request and nothing more: `waitForResult` with no time left makes exactly one poll. */
const ASK_ONCE_MS = 0;

const isAborted = (signal: AbortSignal): boolean => signal.aborted;

/** A submit that did not answer (the client's own request timeout is a `network` error) is `model_timeout`. */
function submitFailure(error: unknown): WallError {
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

export type StartVideoDeps = {
  client: HiggsfieldClient;
  newIdempotencyKey: () => string;
  /** The request's signal: the browser went away. */
  signal: AbortSignal;
  /** Called as soon as the job exists or its submission has failed, for the log line: never the photo or the prompt. */
  onCall?: (info: { model: string; requestId: string | undefined }) => void;
};

export type PollVideoDeps = {
  client: HiggsfieldClient;
  signal: AbortSignal;
  /** Host check and fetch of the result download (tests; production uses the defaults). */
  downloadOptions?: Omit<DownloadOptions, "signal">;
};

/**
 * Uploads the image (the shown render, as a PNG) and submits the one job that turns it into the
 * promo clip: a camera glide towards the wall's foreground and then an arc to the right past it
 * (the mannequin and the table the arrangement has, see `foreground`) made by the video
 * model. Never retried.
 * Answers the job id (Higgsfield's request id) at once; the clip is fetched by `pollVideo`. A
 * request that was aborted after the submit cancels the job, best effort.
 */
export async function startVideo(
  image: Uint8Array,
  foreground: Foreground,
  deps: StartVideoDeps,
): Promise<string> {
  const model = VIDEO_MODELS[VIDEO_MODEL];
  let imageUrl: string;
  try {
    imageUrl = await deps.client.uploadImage(image, PNG, deps.signal);
  } catch (error) {
    throw uploadFailure(error);
  }
  // Aborted before the submit: nothing is submitted.
  if (deps.signal.aborted) {
    throw new WallError("model_failed", "The request was aborted.");
  }
  let requestId: string;
  try {
    const submitted = await deps.client.submit(
      model.path,
      model.buildBody({
        prompt: videoPrompt(foreground),
        imageUrls: [imageUrl],
      }),
      { idempotencyKey: deps.newIdempotencyKey(), signal: deps.signal },
    );
    requestId = submitted.request_id;
  } catch (error) {
    deps.onCall?.({ model: model.id, requestId: undefined });
    throw submitFailure(error);
  }
  deps.onCall?.({ model: model.id, requestId });
  // TypeScript narrowed `aborted` to false above, but it can flip during the submit.
  if (isAborted(deps.signal)) {
    await cancelVideo(requestId, deps.client);
    throw new WallError("model_failed", "The request was aborted.");
  }
  return requestId;
}

/**
 * Asks once how the job stands. `undefined` is "not yet": queued, in progress, or a status that
 * could not be read right now (the job is paid, a blip must not lose it). A terminal state or an
 * upstream error that will not mend ends it; a finished job answers the clip's bytes.
 */
export async function pollVideo(
  jobId: string,
  deps: PollVideoDeps,
): Promise<Buffer | undefined> {
  let result;
  try {
    result = await deps.client.waitForResult(jobId, {
      signal: deps.signal,
      deadlineMs: ASK_ONCE_MS,
    });
  } catch (error) {
    // Still running and a retryable failure both surface as a timeout.
    if (error instanceof HiggsfieldError && error.kind === "timeout") {
      return undefined;
    }
    throw new WallError("model_failed", "The image service failed.", {
      cause: error,
    });
  }
  if (result.status === "nsfw") {
    throw new WallError(
      "content_rejected",
      "The image service rejected the photo.",
    );
  }
  const url = result.status === "completed" ? result.imageUrls[0] : undefined;
  if (url === undefined) {
    throw new WallError("model_failed", "The image service failed.");
  }
  try {
    return await downloadImage(url, {
      maxBytes: MAX_VIDEO_BYTES,
      ...deps.downloadOptions,
      expect: "video",
      signal: deps.signal,
    });
  } catch (error) {
    throw new WallError("model_failed", "The image service failed.", {
      cause: error,
    });
  }
}

/** Cancels the job. Higgsfield only stops queued jobs; whatever goes wrong here is swallowed. */
export async function cancelVideo(
  jobId: string,
  client: Pick<HiggsfieldClient, "cancel">,
): Promise<void> {
  try {
    await client.cancel(jobId);
  } catch {
    // Best effort: a job that cannot be cancelled runs on and is billed, as before.
  }
}
