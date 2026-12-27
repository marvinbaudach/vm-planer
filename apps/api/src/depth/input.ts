import { openImage } from "../image/open.ts";
import { readImageSize } from "../image/region.ts";
import {
  DEPTH_MAX_LONG_SIDE,
  DEPTH_MEAN,
  DEPTH_PATCH,
  DEPTH_SHORT_SIDE,
  DEPTH_STD,
} from "./config.ts";

const RGB_CHANNELS = 3;
const BYTE_MAX = 255;

/** The model input: planar RGB (`[3, height, width]`), normalised. */
export type DepthInput = {
  readonly data: Float32Array;
  readonly width: number;
  readonly height: number;
};

const toPatchMultiple = (side: number): number =>
  Math.max(DEPTH_PATCH, Math.round(side / DEPTH_PATCH) * DEPTH_PATCH);

/**
 * The size the model sees: the short side `DEPTH_SHORT_SIDE` unless that would
 * take the long side above `DEPTH_MAX_LONG_SIDE` (a very elongated photo), both
 * sides rounded to a multiple of `DEPTH_PATCH`, at least one patch.
 */
export function depthInputSize(
  width: number,
  height: number,
): { readonly width: number; readonly height: number } {
  const scale = Math.min(
    DEPTH_SHORT_SIDE / Math.min(width, height),
    DEPTH_MAX_LONG_SIDE / Math.max(width, height),
  );
  return {
    width: toPatchMultiple(width * scale),
    height: toPatchMultiple(height * scale),
  };
}

/**
 * The whole photo as the depth model wants it: EXIF rotation applied (so the
 * pixels match the displayed size above), flattened on white, alpha dropped,
 * resized with the cubic kernel (the aspect ratio shifts by the rounding
 * only), RGB / 255, then mean and std per channel.
 */
export async function depthInput(photo: Uint8Array): Promise<DepthInput> {
  const source = await readImageSize(photo);
  const size = depthInputSize(source.width, source.height);
  const { data, info } = await (
    await openImage(photo)
  )
    .rotate()
    .flatten({ background: "#ffffff" })
    .removeAlpha()
    .resize({
      width: size.width,
      height: size.height,
      fit: "fill",
      kernel: "cubic",
    })
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== RGB_CHANNELS) {
    throw new Error(
      `Expected ${String(RGB_CHANNELS)} channels, got ${String(info.channels)}.`,
    );
  }
  const cells = info.width * info.height;
  const planar = new Float32Array(cells * RGB_CHANNELS);
  for (let channel = 0; channel < RGB_CHANNELS; channel += 1) {
    const mean = DEPTH_MEAN[channel] ?? 0;
    const std = DEPTH_STD[channel] ?? 1;
    for (let cell = 0; cell < cells; cell += 1) {
      const byte = data[cell * RGB_CHANNELS + channel] ?? 0;
      planar[channel * cells + cell] = (byte / BYTE_MAX - mean) / std;
    }
  }
  return { data: planar, width: info.width, height: info.height };
}
