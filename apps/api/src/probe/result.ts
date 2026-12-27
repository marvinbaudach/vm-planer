import {
  ASPECT_TOLERANCE,
  aspectDeviation,
  pasteBack,
  readImageSize,
} from "../image/region.ts";
import type { ImageSize, PixelRect } from "../image/region.ts";

export type ProcessedResult = {
  readonly outputSize: ImageSize;
  /** |output ratio / crop ratio - 1|. */
  readonly aspectDeviation: number;
  /** True when the shape differed by more than the tolerance and the result was cropped, not stretched. */
  readonly aspectAdjusted: boolean;
  /** The full photo with the result pasted into the crop. */
  readonly full: Buffer;
};

/** Pastes a downloaded result into `base` at `cropRect` and measures how well its shape fitted. */
export async function processResult(
  base: Uint8Array,
  result: Uint8Array,
  cropRect: PixelRect,
  featherPx: number,
): Promise<ProcessedResult> {
  const outputSize = await readImageSize(result);
  const deviation = aspectDeviation(outputSize, cropRect);
  const full = await pasteBack(base, result, cropRect, featherPx);
  return {
    outputSize,
    aspectDeviation: deviation,
    aspectAdjusted: deviation > ASPECT_TOLERANCE,
    full,
  };
}

export function describeAspectAdjustment(
  model: string,
  deviation: number,
): string {
  return `${model}: the result's shape is ${(deviation * 100).toFixed(0)} % off the crop's; it was cropped to the centre to avoid distortion, so content at its edges is missing.`;
}
