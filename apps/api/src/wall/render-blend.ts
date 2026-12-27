import sharp from "sharp";
import { MAX_INPUT_PIXELS, openImage } from "../image/open.ts";
import type { ImageSize, PixelRect } from "../image/region.ts";
import { outsideWeights } from "../image/shape-weight.ts";
import {
  RENDER_FEATHER_FRACTION,
  RENDER_FEATHER_MAX_PX,
  RENDER_FEATHER_MIN_PX,
} from "./config.ts";

/** A side's feather never drops below this, even when the margin there is thinner. */
const MIN_SIDE_FEATHER_PX = 2;
const OPAQUE = 255;
const RGB = 3;
const RGBA = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * The feather of one side of the crop: none on the photo's border (nothing to
 * blend into), otherwise the common width, cut down to the margin between the
 * crop's edge and the frame so that the frame itself stays opaque.
 */
function sideFeather(
  touchesBorder: boolean,
  margin: number,
  width: number,
): number {
  return touchesBorder
    ? 0
    : Math.max(MIN_SIDE_FEATHER_PX, Math.min(width, margin));
}

export type SideFeathers = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** The common feather width of a crop, before a side's margin or the photo's border cut it down. */
function featherWidth(cropRect: PixelRect): number {
  return clamp(
    Math.round(
      RENDER_FEATHER_FRACTION * Math.min(cropRect.width, cropRect.height),
    ),
    RENDER_FEATHER_MIN_PX,
    RENDER_FEATHER_MAX_PX,
  );
}

/** The feather of each side of `cropRect`, as `blendRender` fades the render in. */
export function sideFeathers(
  cropRect: PixelRect,
  regionRect: PixelRect,
  photoSize: ImageSize,
): SideFeathers {
  const { width, height } = cropRect;
  const feather = featherWidth(cropRect);
  return {
    left: sideFeather(
      cropRect.left === 0,
      regionRect.left - cropRect.left,
      feather,
    ),
    top: sideFeather(
      cropRect.top === 0,
      regionRect.top - cropRect.top,
      feather,
    ),
    right: sideFeather(
      cropRect.left + width === photoSize.width,
      cropRect.left + width - (regionRect.left + regionRect.width),
      feather,
    ),
    bottom: sideFeather(
      cropRect.top + height === photoSize.height,
      cropRect.top + height - (regionRect.top + regionRect.height),
      feather,
    ),
  };
}

/** Weight of the render at `distance` pixels from the crop's edge (0 = outermost row). */
function ramp(distance: number, feather: number): number {
  return feather <= 0 ? 1 : Math.min(1, distance / feather);
}

/**
 * The shape's weight for a crop pixel: `outsideWeights` on `regionRect`'s grid, read at the
 * nearest pixel of `regionRect`.
 */
function shapeCut(
  shape: readonly (readonly [number, number])[],
  cropRect: PixelRect,
  regionRect: PixelRect,
  feather: number,
): (x: number, y: number) => number {
  const weights = outsideWeights(
    regionRect,
    shape.map(([x, y]) => [x * regionRect.width, y * regionRect.height]),
    feather,
  );
  const nearest = (
    crop: number,
    cropStart: number,
    start: number,
    length: number,
  ): number => clamp(cropStart + crop - start, 0, length - 1);
  return (x, y) =>
    weights[
      nearest(y, cropRect.top, regionRect.top, regionRect.height) *
        regionRect.width +
        nearest(x, cropRect.left, regionRect.left, regionRect.width)
    ] ?? 1;
}

/**
 * Lays `render` (already scaled to `cropRect`) over `photo` at `cropRect`. The
 * render fades in over the margin between the crop's edge and `regionRect`, so
 * the model's slightly different tone and position do not show as a hard
 * rectangle. The outermost row of a feathered side is the photo's own pixels,
 * and the frame is the render's. The result is a PNG.
 * With `shape` (a polygon in fractions of `regionRect`) the render's weight is
 * cut by the shape: 1 inside it, falling to 0 over the feather width outside
 * it. A pixel in the margin takes the shape's weight of the nearest pixel of
 * `regionRect`, so a side the shape lies on blends as without a shape and a
 * side it has left is cut straight through the margin.
 */
export async function blendRender(
  photo: Uint8Array,
  render: Uint8Array,
  cropRect: PixelRect,
  regionRect: PixelRect,
  photoSize: ImageSize,
  shape?: readonly (readonly [number, number])[],
): Promise<Buffer> {
  const { width, height } = cropRect;
  const { left, top, right, bottom } = sideFeathers(
    cropRect,
    regionRect,
    photoSize,
  );

  const rgb = await sharp(render, { limitInputPixels: MAX_INPUT_PIXELS })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const rgba = Buffer.alloc(width * height * RGBA);
  const cut =
    shape === undefined
      ? undefined
      : shapeCut(shape, cropRect, regionRect, featherWidth(cropRect));
  for (let y = 0; y < height; y += 1) {
    const wy = Math.min(ramp(y, top), ramp(height - 1 - y, bottom));
    for (let x = 0; x < width; x += 1) {
      const weight = Math.min(
        wy,
        ramp(x, left),
        ramp(width - 1 - x, right),
        cut?.(x, y) ?? 1,
      );
      const at = (y * width + x) * RGBA;
      rgb.copy(rgba, at, (y * width + x) * RGB, (y * width + x + 1) * RGB);
      rgba[at + RGB] = Math.round(weight * OPAQUE);
    }
  }
  const patch = await sharp(rgba, {
    raw: { width, height, channels: RGBA },
  })
    .png()
    .toBuffer();
  return (await openImage(photo))
    .rotate()
    .composite([{ input: patch, left: cropRect.left, top: cropRect.top }])
    .png()
    .toBuffer();
}
