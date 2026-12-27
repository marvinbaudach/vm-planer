import { collectionById, frameShape, type Region } from "@vm-planner/wall";
import {
  MODELS,
  supportsReferenceCount,
  type ModelId,
  type Resolution,
} from "../higgsfield/models.ts";
import type { HiggsfieldClient } from "../higgsfield/types.ts";
import {
  cropRegion,
  overlaySketch,
  pasteBack,
  readImageSize,
  regionToPixels,
  resizeTo,
  type PixelRect,
} from "../image/region.ts";
import { planCrop } from "../probe/crop-plan.ts";
import { downloadImage, type DownloadOptions } from "../probe/download.ts";
import {
  CLEAR_2K_MIN_SIDE,
  MARGIN_FRACTION,
  RENDER_BORDER_SNAP_FRACTION,
  RENDER_MODEL,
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
import { alignRender, type Alignment } from "./render-align.ts";
import { blendRender } from "./render-blend.ts";
import { lineUpEdges, type EdgeShifts } from "./render-edge.ts";
import { buildWallRenderPrompt, colourNames } from "./render-prompt.ts";
import type { RefImage, RenderSpec } from "./render-upload.ts";

const PNG = "image/png";

// `video.ts` takes the upload mapping from here.
export { uploadFailure };

export type StartRenderDeps = {
  client: HiggsfieldClient;
  newIdempotencyKey: () => string;
  /** The request's signal: the browser went away. */
  signal: AbortSignal;
  /** Replaces `RENDER_MODEL` (tests). */
  model?: ModelId;
  /** Called as soon as the job exists or its submission has failed, for the log line: the model, the job id and the prompt text, never the photo. */
  onCall?: (info: {
    model: string;
    requestId: string | undefined;
    prompt: string;
  }) => void;
};

export type FinishRenderDeps = {
  client: Pick<HiggsfieldClient, "waitForResult">;
  /** The request's signal: the browser went away. */
  signal: AbortSignal;
  /** Host check and fetch of the result download (tests; production uses the defaults). */
  downloadOptions?: Omit<DownloadOptions, "signal">;
  /** Replaces `RENDER_MODEL` (tests); the start and the collect must use the same one. */
  model?: ModelId;
  /**
   * Called once the result is placed, for the log line: the alignment, or
   * undefined when none was used, and the corrections made along the crop's
   * edges (see `lineUpEdges`), or undefined when there were none.
   */
  onPlaced?: (
    alignment: Alignment | undefined,
    edgeShifts: EdgeShifts | undefined,
  ) => void;
};

type PlacedRender = {
  readonly render: Buffer;
  readonly rect: PixelRect;
  readonly alignment?: Alignment;
};

/** The crop's longer side decides the resolution, as for a clear. */
function resolutionFor(size: { width: number; height: number }): Resolution {
  return Math.max(size.width, size.height) > CLEAR_2K_MIN_SIDE ? "2k" : "1k";
}

/**
 * Where the crop and the frame lie in the photo. The one function both halves take their
 * rectangles from, so that the crop sent to the model and the crop the result is laid onto
 * cannot differ.
 */
export async function planRender(
  photo: Uint8Array,
  region: Region,
  modelId: ModelId,
): Promise<{
  size: { width: number; height: number };
  cropRect: PixelRect;
  regionRect: PixelRect;
}> {
  const size = await readImageSize(photo);
  const { cropRect, regionRect } = planCrop(
    region,
    size,
    MARGIN_FRACTION,
    [modelId],
    RENDER_BORDER_SNAP_FRACTION,
  );
  return { size, cropRect, regionRect };
}

/**
 * Submits the one job that renders the arrangement into the frame of the cleared working photo
 * and answers its id (Higgsfield's request id) at once; `finishRender` collects the result. The
 * model gets the cleared crop (the frame plus a margin), the same crop with the sketch laid over
 * the frame, then the product photos. `sketch` covers the frame only and is scaled to it. The job
 * is never retried; a request that was aborted after the submit cancels it, best effort.
 */
export async function startRender(
  photo: Uint8Array,
  sketch: Uint8Array,
  refs: readonly RefImage[],
  spec: RenderSpec,
  deps: StartRenderDeps,
): Promise<string> {
  const modelId = deps.model ?? RENDER_MODEL;
  const model = MODELS[modelId];
  // The crop, the sketch and every product photo go to the model.
  const imageCount = 2 + refs.length;
  if (!supportsReferenceCount(modelId, imageCount)) {
    throw new WallError(
      "not_configured",
      `The render model ${modelId} takes at most ${String(model.maxReferenceImages)} images, the render sends ${String(imageCount)}.`,
    );
  }
  const { cropRect, regionRect } = await planRender(
    photo,
    spec.region,
    modelId,
  );
  const crop = await cropRegion(photo, cropRect);
  const sketched = await overlaySketch(crop, sketch, {
    left: regionRect.left - cropRect.left,
    top: regionRect.top - cropRect.top,
    width: regionRect.width,
    height: regionRect.height,
  });
  const prompt = buildWallRenderPrompt(
    spec.refs,
    spec.light,
    spec.note,
    spec.arrangement,
    spec.corrections,
    spec.setup === true,
    colourNames(spec.products),
    spec.collection === undefined ? undefined : collectionById(spec.collection),
  );
  let imageUrls: string[];
  try {
    imageUrls = await Promise.all([
      deps.client.uploadImage(crop, PNG, deps.signal),
      deps.client.uploadImage(sketched, PNG, deps.signal),
      ...refs.map((ref) =>
        deps.client.uploadImage(ref.bytes, ref.contentType, deps.signal),
      ),
    ]);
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
        prompt,
        imageUrls,
        aspectRatio: cropRect.width / cropRect.height,
        resolution: resolutionFor(cropRect),
      }),
      { idempotencyKey: deps.newIdempotencyKey(), signal: deps.signal },
    );
    requestId = submitted.request_id;
  } catch (error) {
    deps.onCall?.({ model: model.id, requestId: undefined, prompt });
    throw submitFailure(error);
  }
  deps.onCall?.({ model: model.id, requestId, prompt });
  // `aborted` can flip during the submit.
  if (deps.signal.aborted) {
    await cancelJob(requestId, deps.client);
    throw new WallError("model_failed", "The request was aborted.");
  }
  return requestId;
}

/**
 * Asks once how the job stands. `undefined` is "not yet". A finished job answers the whole photo
 * in which only the crop's rectangle (the result aligned to the photo, see `alignRender`, lined
 * up with it along its edges, see `lineUpEdges`, and blended in over its margin, see
 * `blendRender`) differs from the input. Needs the photo the job was started with; collecting
 * again gives the same answer and submits nothing.
 */
export async function finishRender(
  jobId: string,
  photo: Uint8Array,
  spec: RenderSpec,
  deps: FinishRenderDeps,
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
  const { size, cropRect, regionRect } = await planRender(
    photo,
    spec.region,
    deps.model ?? RENDER_MODEL,
  );
  const crop = await cropRegion(photo, cropRect);
  const placed = await resultInCrop(crop, image, cropRect, regionRect);
  // A failed line-up is not a failed render: the render goes in as it is.
  const lined = await lineUpEdges(
    photo,
    placed.render,
    placed.rect,
    regionRect,
    size,
  ).catch(() => undefined);
  deps.onPlaced?.(placed.alignment, lined?.shifts);
  return await blendRender(
    photo,
    lined?.render ?? placed.render,
    placed.rect,
    regionRect,
    size,
    frameShape(spec.region),
  );
}

/**
 * The answer of `MODEL_PROVIDER=fake`: the sketch pasted into the photo at
 * the frame (inside its shape, when it has one), with no image service involved.
 */
export async function renderFake(
  photo: Uint8Array,
  sketch: Uint8Array,
  region: Region,
): Promise<Buffer> {
  const regionRect = regionToPixels(region, await readImageSize(photo), 0);
  return pasteBack(photo, sketch, regionRect, 0, frameShape(region));
}

/**
 * The model's result laid onto the crop: aligned to the room in the crop
 * where that can be found and covers the frame (see `alignRender`), otherwise
 * scaled to the crop's size. A failed alignment is not a failed render; an
 * image that cannot be decoded is the service's failure.
 */
async function resultInCrop(
  crop: Uint8Array,
  result: Uint8Array,
  cropRect: PixelRect,
  regionRect: PixelRect,
): Promise<PlacedRender> {
  const aligned = await alignRender(crop, result, cropRect, regionRect).catch(
    () => undefined,
  );
  if (aligned !== undefined) return aligned;
  try {
    return { render: await resizeTo(result, cropRect), rect: cropRect };
  } catch (cause) {
    throw new WallError(
      "model_failed",
      "The image service sent no usable image.",
      { cause },
    );
  }
}
