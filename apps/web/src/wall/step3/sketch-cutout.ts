/** Pixels this close to the backdrop colour (RGB distance) are fully clear. */
export const CLEAR_BELOW = 14;
/** Backdrop reaches over this distance; between the two the edge fades out. */
export const SOLID_ABOVE = 44;

const CHANNELS = 4;
export const CORNER = 3;

export type Rgb = readonly [number, number, number];

/** The mean colour of a small square in each of the four corners. */
export function cornerColour(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Rgb {
  const sum = [0, 0, 0];
  let count = 0;
  for (const x0 of [0, width - CORNER]) {
    for (const y0 of [0, height - CORNER]) {
      for (let y = y0; y < y0 + CORNER; y++) {
        for (let x = x0; x < x0 + CORNER; x++) {
          const at = (y * width + x) * CHANNELS;
          sum[0] = (sum[0] ?? 0) + (rgba[at] ?? 0);
          sum[1] = (sum[1] ?? 0) + (rgba[at + 1] ?? 0);
          sum[2] = (sum[2] ?? 0) + (rgba[at + 2] ?? 0);
          count++;
        }
      }
    }
  }
  return [(sum[0] ?? 0) / count, (sum[1] ?? 0) / count, (sum[2] ?? 0) / count];
}

/**
 * A copy of the RGBA pixels with the plain backdrop made transparent: what has the colour of
 * the photo's corners and is connected to its border. The fade between `CLEAR_BELOW` and
 * `SOLID_ABOVE` keeps the garment's edge soft. A photo smaller than a corner square is returned
 * as it is.
 */
export function knockOutBackdrop(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(rgba);
  if (width < CORNER || height < CORNER) {
    return out;
  }
  const [r, g, b] = cornerColour(rgba, width, height);
  const distance = (pixel: number): number =>
    Math.hypot(
      (rgba[pixel * CHANNELS] ?? 0) - r,
      (rgba[pixel * CHANNELS + 1] ?? 0) - g,
      (rgba[pixel * CHANNELS + 2] ?? 0) - b,
    );
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const visit = (x: number, y: number): void => {
    const pixel = y * width + x;
    if (seen[pixel] === 0 && distance(pixel) < SOLID_ABOVE) {
      seen[pixel] = 1;
      stack.push(pixel);
    }
  };
  for (let x = 0; x < width; x++) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    visit(0, y);
    visit(width - 1, y);
  }
  for (let pixel = stack.pop(); pixel !== undefined; pixel = stack.pop()) {
    const x = pixel % width;
    const y = (pixel - x) / width;
    const fade = (distance(pixel) - CLEAR_BELOW) / (SOLID_ABOVE - CLEAR_BELOW);
    out[pixel * CHANNELS + 3] = Math.round(
      255 * Math.min(Math.max(fade, 0), 1),
    );
    if (x > 0) visit(x - 1, y);
    if (x < width - 1) visit(x + 1, y);
    if (y > 0) visit(x, y - 1);
    if (y < height - 1) visit(x, y + 1);
  }
  return out;
}

/** Pixels at least this opaque count as the garment when its bounds are taken. */
const VISIBLE = 32;

export type Bounds = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/**
 * The smallest rectangle holding every visible pixel, in pixels; the whole photo when none is
 * visible, so nothing is cut away from an empty cut-out.
 */
export function visibleBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Bounds {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((rgba[(y * width + x) * CHANNELS + 3] ?? 0) >= VISIBLE) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return right < 0
    ? { x: 0, y: 0, width, height }
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
