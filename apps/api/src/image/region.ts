import sharp from "sharp";
import type { Sharp } from "sharp";
import { MAX_INPUT_PIXELS, inspectImage, openImage } from "./open.ts";
import { insideWeights } from "./shape-weight.ts";

export type Region01 = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type ImageSize = { readonly width: number; readonly height: number };

/** A pixel rectangle; `left`/`top` are the first pixel inside it. */
export type PixelRect = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

const CHANNELS = 4;
/**
 * A result whose aspect ratio is further from the target than this is not
 * stretched into it: it is cropped to fit instead.
 */
export const ASPECT_TOLERANCE = 0.03;
/** Absorbs float noise such as 0.2 + 0.4 = 0.6000000000000001 before rounding. */
const PIXEL_EPSILON = 1e-6;
/** EXIF orientations 5..8 swap width and height once applied. */
const FIRST_SWAPPING_ORIENTATION = 5;

/**
 * Maps a 0..1 region to pixels, grown by `marginFraction` of its own width and
 * height on every side and clamped to the image. Outward rounding keeps the
 * whole region inside the result.
 */
export function regionToPixels(
  region: Region01,
  image: ImageSize,
  marginFraction: number,
): PixelRect {
  if (region.width <= 0 || region.height <= 0) {
    throw new RangeError("Region must have a positive width and height");
  }
  if (marginFraction < 0) throw new RangeError("Margin must not be negative");
  const marginX = region.width * marginFraction;
  const marginY = region.height * marginFraction;
  const left = clamp(
    Math.floor((region.x - marginX) * image.width + PIXEL_EPSILON),
    0,
    image.width - 1,
  );
  const top = clamp(
    Math.floor((region.y - marginY) * image.height + PIXEL_EPSILON),
    0,
    image.height - 1,
  );
  const right = clamp(
    Math.ceil(
      (region.x + region.width + marginX) * image.width - PIXEL_EPSILON,
    ),
    left + 1,
    image.width,
  );
  const bottom = clamp(
    Math.ceil(
      (region.y + region.height + marginY) * image.height - PIXEL_EPSILON,
    ),
    top + 1,
    image.height,
  );
  return { left, top, width: right - left, height: bottom - top };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Pixel size as displayed, i.e. with the EXIF orientation applied. */
export async function readImageSize(bytes: Uint8Array): Promise<ImageSize> {
  const { width, height, orientation } = await inspectImage(bytes);
  return orientation !== undefined && orientation >= FIRST_SWAPPING_ORIENTATION
    ? { width: height, height: width }
    : { width, height };
}

/** |ratio of `actual` / ratio of `expected` - 1|: 0 for the same shape. */
export function aspectDeviation(
  actual: ImageSize,
  expected: ImageSize,
): number {
  return Math.abs(
    actual.width / actual.height / (expected.width / expected.height) - 1,
  );
}

/**
 * Grows `rect` (never shrinks it) until its ratio is `ratio`, keeping it
 * centred where the photo allows and shifting it back inside otherwise.
 * Returns `rect` unchanged when the grown rectangle would not fit into
 * `image`, or when it already has that ratio.
 */
export function growToAspectRatio(
  rect: PixelRect,
  image: ImageSize,
  ratio: number,
): PixelRect {
  if (!Number.isFinite(ratio) || ratio <= 0) {
    throw new RangeError("Aspect ratio must be a positive number");
  }
  const wanted =
    rect.width / rect.height < ratio
      ? { width: Math.round(rect.height * ratio), height: rect.height }
      : { width: rect.width, height: Math.round(rect.width / ratio) };
  if (wanted.width === rect.width && wanted.height === rect.height) {
    return rect;
  }
  if (wanted.width > image.width || wanted.height > image.height) return rect;
  return {
    left: clamp(
      rect.left - Math.floor((wanted.width - rect.width) / 2),
      0,
      image.width - wanted.width,
    ),
    top: clamp(
      rect.top - Math.floor((wanted.height - rect.height) / 2),
      0,
      image.height - wanted.height,
    ),
    ...wanted,
  };
}

export async function cropRegion(
  photo: Uint8Array,
  rect: PixelRect,
): Promise<Buffer> {
  return (await openImage(photo)).rotate().extract(rect).png().toBuffer();
}

/**
 * `edited` (EXIF orientation applied) scaled to `size`: stretched when its
 * shape is within `ASPECT_TOLERANCE` of the target, otherwise cropped to the
 * centre so that nothing is distorted.
 */
async function fitTo(edited: Uint8Array, size: ImageSize): Promise<Sharp> {
  const shown = await readImageSize(edited);
  const fit =
    aspectDeviation(shown, size) > ASPECT_TOLERANCE ? "cover" : "fill";
  return (await openImage(edited))
    .rotate()
    .resize(size.width, size.height, { fit, position: "centre" });
}

/** Scales `image` to `size`, with the same fit rule as `pasteBack`. */
export async function resizeTo(
  image: Uint8Array,
  size: ImageSize,
): Promise<Buffer> {
  return (await fitTo(image, size)).png().toBuffer();
}

/** Lays a transparent sketch (drawn over `sketchRect`'s area) onto `base`. */
export async function overlaySketch(
  base: Uint8Array,
  sketch: Uint8Array,
  sketchRect: PixelRect,
): Promise<Buffer> {
  const fitted = await (
    await openImage(sketch)
  )
    .rotate()
    .resize(sketchRect.width, sketchRect.height, { fit: "fill" })
    .png()
    .toBuffer();
  return (await openImage(base))
    .composite([{ input: fitted, left: sketchRect.left, top: sketchRect.top }])
    .png()
    .toBuffer();
}

/** Weight of the edited pixel at distance `d` (0 = outermost row) from an edge. */
function ramp(distance: number, featherPx: number): number {
  return featherPx <= 0 ? 1 : Math.min(1, (distance + 0.5) / featherPx);
}

/**
 * Puts `edited` (any size, scaled to `rect`) back into `original` at `rect`.
 * A result whose shape differs from `rect` by more than `ASPECT_TOLERANCE` is
 * cropped to the centre instead of stretched.
 * The blend fades over `featherPx` pixels along every side of the rectangle
 * that does not lie on the image border. Pixels outside `rect` are copied
 * from the original without touching them, so they stay byte-identical once
 * decoded. The result is a PNG.
 * With `shape` (a polygon in fractions of `rect`) the edited pixels go only
 * inside the polygon, faded over `featherPx` inside every polygon edge that
 * is not on a side of `rect` lying on the image border; every pixel outside
 * the polygon is the original's.
 */
export async function pasteBack(
  original: Uint8Array,
  edited: Uint8Array,
  rect: PixelRect,
  featherPx: number,
  shape?: readonly (readonly [number, number])[],
): Promise<Buffer> {
  const base = await (
    await openImage(original)
  )
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = base.info;
  if (
    rect.left < 0 ||
    rect.top < 0 ||
    rect.left + rect.width > width ||
    rect.top + rect.height > height
  ) {
    throw new RangeError("Rectangle does not fit into the original image");
  }
  const patch = await (
    await fitTo(edited, rect)
  )
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer();

  const out = Buffer.from(base.data);
  const featherLeft = rect.left > 0 ? featherPx : 0;
  const featherTop = rect.top > 0 ? featherPx : 0;
  const featherRight = rect.left + rect.width < width ? featherPx : 0;
  const featherBottom = rect.top + rect.height < height ? featherPx : 0;
  const shapeWeights =
    shape === undefined
      ? null
      : insideWeights(
          rect,
          shape.map(([x, y]) => [x * rect.width, y * rect.height]),
          featherPx,
          {
            left: rect.left === 0,
            top: rect.top === 0,
            right: rect.left + rect.width === width,
            bottom: rect.top + rect.height === height,
          },
        );

  for (let y = 0; y < rect.height; y += 1) {
    const wy = Math.min(
      ramp(y, featherTop),
      ramp(rect.height - 1 - y, featherBottom),
    );
    for (let x = 0; x < rect.width; x += 1) {
      const weight =
        shapeWeights === null
          ? Math.min(
              wy,
              ramp(x, featherLeft),
              ramp(rect.width - 1 - x, featherRight),
            )
          : (shapeWeights[y * rect.width + x] ?? 0);
      const at = ((rect.top + y) * width + rect.left + x) * CHANNELS;
      const from = (y * rect.width + x) * CHANNELS;
      // The alpha channel (last) stays the original's.
      for (let c = 0; c < CHANNELS - 1; c += 1) {
        const mixed =
          (out[at + c] ?? 0) * (1 - weight) + (patch[from + c] ?? 0) * weight;
        out[at + c] = Math.round(mixed);
      }
    }
  }
  return sharp(out, {
    raw: { width, height, channels: CHANNELS },
    limitInputPixels: MAX_INPUT_PIXELS,
  })
    .png()
    .toBuffer();
}
