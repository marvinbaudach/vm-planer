import sharp from "sharp";
import { MAX_INPUT_PIXELS, openImage } from "./open.ts";
import type { ImageSize, PixelRect } from "./region.ts";

const CHANNELS = 4;

type Decoded = { readonly data: Buffer; readonly size: ImageSize };

/** The picture as raw RGBA with the EXIF orientation applied, the way `pasteBack` reads it. */
async function decode(bytes: Uint8Array): Promise<Decoded> {
  const { data, info } = await (
    await openImage(bytes)
  )
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, size: { width: info.width, height: info.height } };
}

/** `rect` cut to the picture; `undefined` when nothing of it lies inside. */
function cutTo(rect: PixelRect, size: ImageSize): PixelRect | undefined {
  const left = Math.max(rect.left, 0);
  const top = Math.max(rect.top, 0);
  const right = Math.min(rect.left + rect.width, size.width);
  const bottom = Math.min(rect.top + rect.height, size.height);
  return right > left && bottom > top
    ? { left, top, width: right - left, height: bottom - top }
    : undefined;
}

/** Pixel distance from the pixel `(x, y)` to `rect`: 0 inside, else to its nearest pixel. */
function distanceTo(rect: PixelRect, x: number, y: number): number {
  const dx = Math.max(rect.left - x, x - (rect.left + rect.width - 1), 0);
  const dy = Math.max(rect.top - y, y - (rect.top + rect.height - 1), 0);
  return Math.hypot(dx, dy);
}

/** `rect` grown by `by` pixels on every side, cut to the picture. */
function grown(rect: PixelRect, by: number, size: ImageSize): PixelRect {
  const margin = Math.ceil(by);
  return (
    cutTo(
      {
        left: rect.left - margin,
        top: rect.top - margin,
        width: rect.width + 2 * margin,
        height: rect.height + 2 * margin,
      },
      size,
    ) ?? rect
  );
}

/**
 * Lays the original's pixels back into `edited` (both whole pictures of the same size) inside the
 * `held` rectangles, and nowhere else.
 *
 * The original's weight is 1 inside a held rectangle and falls to 0 over `featherPx` pixels
 * outside it. It is 0 inside a `winning` rectangle and rises to its full value over the same
 * distance outside it, so a winning rectangle keeps the edited picture even where a held one
 * covers it. Rectangles are pixel rectangles in the picture and are cut to it. A pixel with
 * weight 0 or 1 is exactly the edited or the original one; the alpha channel stays the edited
 * picture's. Without a held rectangle the edited bytes are returned as they are. The result is a
 * PNG.
 */
export async function restoreOriginal(
  edited: Buffer,
  original: Uint8Array,
  held: readonly PixelRect[],
  winning: readonly PixelRect[],
  featherPx: number,
): Promise<Buffer> {
  if (held.length === 0) return edited;
  const [top, bottom] = await Promise.all([decode(edited), decode(original)]);
  const { width, height } = top.size;
  if (width !== bottom.size.width || height !== bottom.size.height) {
    throw new RangeError("The two pictures must have the same size");
  }
  const holds = held.flatMap((rect) => cutTo(rect, top.size) ?? []);
  const wins = winning.flatMap((rect) => cutTo(rect, top.size) ?? []);
  const feather = Math.max(featherPx, 0);
  const out = Buffer.from(top.data);

  const holdWeight = (x: number, y: number): number =>
    holds.reduce((best, rect) => {
      const d = distanceTo(rect, x, y);
      return Math.max(best, feather <= 0 ? (d === 0 ? 1 : 0) : 1 - d / feather);
    }, 0);
  const winFactor = (x: number, y: number): number =>
    wins.reduce((least, rect) => {
      const d = distanceTo(rect, x, y);
      return Math.min(least, feather <= 0 ? (d === 0 ? 0 : 1) : d / feather);
    }, 1);

  // Each pixel is computed once, however many held areas overlap it.
  const seen = new Uint8Array(width * height);
  for (const hold of holds) {
    const area = grown(hold, feather, top.size);
    for (let y = area.top; y < area.top + area.height; y += 1) {
      for (let x = area.left; x < area.left + area.width; x += 1) {
        const index = y * width + x;
        if (seen[index] === 1) continue;
        seen[index] = 1;
        const weight = Math.min(1, holdWeight(x, y)) * winFactor(x, y);
        if (weight <= 0) continue;
        const at = index * CHANNELS;
        // The alpha channel (last) stays the edited picture's.
        for (let c = 0; c < CHANNELS - 1; c += 1) {
          out[at + c] = Math.round(
            (top.data[at + c] ?? 0) * (1 - weight) +
              (bottom.data[at + c] ?? 0) * weight,
          );
        }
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
