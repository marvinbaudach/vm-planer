import { frameShape, type Region } from "@vm-planner/wall";
import sharp from "sharp";
import { MODELS, type Resolution } from "../higgsfield/models.ts";
import type { HiggsfieldClient } from "../higgsfield/types.ts";
import type { PixelRect } from "../image/region.ts";
import {
  cropRegion,
  pasteBack,
  readImageSize,
  resizeTo,
} from "../image/region.ts";
import { restoreOriginal } from "../image/restore.ts";
import { downloadImage, type DownloadOptions } from "../probe/download.ts";
import { planCrop } from "../probe/crop-plan.ts";
import { heldAndWinning } from "./clear-keep.ts";
import { buildWallClearPrompt } from "./clear-prompt.ts";
import {
  CLEAR_2K_MIN_SIDE,
  CLEAR_MODEL,
  FEATHER_PX,
  MARGIN_FRACTION,
} from "./config.ts";
import { WallError } from "./errors.ts";
import {
  askOnce,
  assertNotAborted,
  cancelJob,
  failureOf,
  submitFailure,
  uploadFailure,
} from "./job.ts";
import type { DetectedInput } from "./upload.ts";

const PNG = "image/png";

export type StartClearDeps = {
  client: HiggsfieldClient;
  newIdempotencyKey: () => string;
  /** The request's signal: the browser went away. */
  signal: AbortSignal;
  /** Called as soon as the job exists or its submission has failed, for the log line: never the photo or the prompt. */
  onCall?: (info: { model: string; requestId: string | undefined }) => void;
};

export type FinishClearDeps = {
  client: Pick<HiggsfieldClient, "waitForResult">;
  /** The request's signal: the browser went away. */
  signal: AbortSignal;
  /** Host check and fetch of the result download (tests; production uses the defaults). */
  downloadOptions?: Omit<DownloadOptions, "signal">;
};

/** The crop and the frame in the photo; the one place both halves take their rectangles from. */
function planClear(
  region: Region,
  size: { width: number; height: number },
): { cropRect: PixelRect; regionRect: PixelRect } {
  return planCrop(region, size, MARGIN_FRACTION, [CLEAR_MODEL]);
}

/**
 * The crop's longer side decides the resolution: above `CLEAR_2K_MIN_SIDE`
 * px the model is asked for 2k, otherwise for 1k.
 */
function resolutionFor(size: { width: number; height: number }): Resolution {
  return Math.max(size.width, size.height) > CLEAR_2K_MIN_SIDE ? "2k" : "1k";
}

/**
 * Submits the one job that clears the frame of the working photo and answers its id
 * (Higgsfield's request id) at once; `finishClear` collects the result. The job is never
 * retried; a request that was aborted after the submit cancels it, best effort.
 */
export async function startClear(
  photo: Uint8Array,
  region: Region,
  detected: readonly DetectedInput[],
  removeUnlisted: boolean,
  deps: StartClearDeps,
): Promise<string> {
  const model = MODELS[CLEAR_MODEL];
  const { cropRect, regionRect } = planClear(
    region,
    await readImageSize(photo),
  );
  const crop = await cropRegion(photo, cropRect);
  let imageUrl: string;
  try {
    imageUrl = await deps.client.uploadImage(crop, PNG, deps.signal);
  } catch (error) {
    throw uploadFailure(error);
  }
  // Aborted before the submit: nothing is submitted.
  assertNotAborted(deps.signal);
  let requestId: string;
  try {
    const submitted = await deps.client.submit(
      model.path,
      model.buildBody({
        prompt: buildWallClearPrompt(
          detected,
          cropRect,
          regionRect,
          removeUnlisted,
        ),
        imageUrls: [imageUrl],
        aspectRatio: cropRect.width / cropRect.height,
        resolution: resolutionFor(cropRect),
      }),
      { idempotencyKey: deps.newIdempotencyKey(), signal: deps.signal },
    );
    requestId = submitted.request_id;
  } catch (error) {
    deps.onCall?.({ model: model.id, requestId: undefined });
    throw submitFailure(error);
  }
  deps.onCall?.({ model: model.id, requestId });
  // `aborted` can flip during the submit.
  if (deps.signal.aborted) {
    await cancelJob(requestId, deps.client);
    throw new WallError("model_failed", "The request was aborted.");
  }
  return requestId;
}

/**
 * Asks once how the job stands. `undefined` is "not yet". A finished job answers the whole
 * photo, in which only the frame's own rectangle (blended over `FEATHER_PX` inside its edge), or
 * its shape when it has one, differs from the input. Needs the photo the job was started with;
 * collecting again gives the same answer and submits nothing.
 *
 * `detected` is the list the start carried (empty when the page sends none): the box of every
 * entry that is kept and reported empty gets the working photo's pixels back, see
 * `heldAndWinning`. Without such an entry the answer is the
 * model's pasted result as it is.
 */
export async function finishClear(
  jobId: string,
  photo: Uint8Array,
  region: Region,
  detected: readonly DetectedInput[],
  deps: FinishClearDeps,
): Promise<Buffer | undefined> {
  const asked = await askOnce(deps.client, jobId, deps.signal);
  if (asked.state === "pending") return undefined;
  if (asked.state === "failed") throw failureOf(asked);
  let image: Buffer;
  try {
    image = await downloadImage(asked.url, {
      ...deps.downloadOptions,
      signal: deps.signal,
    });
  } catch (error) {
    throw new WallError("model_failed", "The image service failed.", {
      cause: error,
    });
  }
  const size = await readImageSize(photo);
  const { cropRect, regionRect } = planClear(region, size);
  const pasted = await pasteBack(
    photo,
    await resultInRegion(image, cropRect, regionRect),
    regionRect,
    FEATHER_PX,
    frameShape(region),
  );
  const { held, winning } = heldAndWinning(detected, regionRect, size);
  return await restoreOriginal(pasted, photo, held, winning, FEATHER_PX);
}

/**
 * The frame's part of the model's result: the result scaled to the crop's
 * size, then cut down to the frame's rectangle. An image that cannot be
 * decoded is the service's failure.
 */
async function resultInRegion(
  result: Uint8Array,
  cropRect: PixelRect,
  regionRect: PixelRect,
): Promise<Buffer> {
  try {
    const scaled = await resizeTo(result, cropRect);
    return await sharp(scaled)
      .extract({
        left: regionRect.left - cropRect.left,
        top: regionRect.top - cropRect.top,
        width: regionRect.width,
        height: regionRect.height,
      })
      .png()
      .toBuffer();
  } catch (cause) {
    throw new WallError(
      "model_failed",
      "The image service sent no usable image.",
      {
        cause,
      },
    );
  }
}
