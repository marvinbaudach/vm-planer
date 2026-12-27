import type { ImageSize, PixelRect } from "../image/region.ts";
import { KEEP_PAD_FRACTION } from "./config.ts";
import type { DetectedInput } from "./upload.ts";

/** Absorbs float noise such as 0.2 + 0.4 = 0.6000000000000001 before rounding. */
const PIXEL_EPSILON = 1e-6;

/** The entries' pixel rectangles for the clearing's second blend. */
export type KeepRects = {
  /** Where the original's pixels come back: kept, reported empty, grown by the pad. */
  readonly held: readonly PixelRect[];
  /** Where the model's pixels stay: the boxes of entries that carry something or are removed. */
  readonly winning: readonly PixelRect[];
};

/** The edges (photo pixels, may be fractional) rounded outwards and cut to the photo; `undefined` when empty. */
function outwards(
  edges: { left: number; top: number; right: number; bottom: number },
  photo: ImageSize,
): PixelRect | undefined {
  const left = Math.max(Math.floor(edges.left + PIXEL_EPSILON), 0);
  const top = Math.max(Math.floor(edges.top + PIXEL_EPSILON), 0);
  const right = Math.min(Math.ceil(edges.right - PIXEL_EPSILON), photo.width);
  const bottom = Math.min(
    Math.ceil(edges.bottom - PIXEL_EPSILON),
    photo.height,
  );
  return right > left && bottom > top
    ? { left, top, width: right - left, height: bottom - top }
    : undefined;
}

/**
 * Sorts the entries into the rectangles that get the original's pixels back (`held`) and the
 * ones where the model's pixels win (`winning`), in photo pixels. The entries' `x`, `width`, `y`
 * and `height` are fractions of the frame's rectangle, not of the photo.
 *
 * An entry is held when it is kept, reported empty and has a vertical extent; its box is grown by
 * `KEEP_PAD_FRACTION` of the frame's width and height on each side. An entry that is not kept, or
 * not reported empty, wins with its own box, over the frame's full height when it has no vertical
 * extent. A kept, empty entry without a vertical extent is neither.
 */
export function heldAndWinning(
  detected: readonly DetectedInput[],
  regionRect: PixelRect,
  photo: ImageSize,
): KeepRects {
  const held: PixelRect[] = [];
  const winning: PixelRect[] = [];
  const padX = KEEP_PAD_FRACTION * regionRect.width;
  const padY = KEEP_PAD_FRACTION * regionRect.height;
  for (const entry of detected) {
    const left = regionRect.left + entry.x * regionRect.width;
    const right = left + entry.width * regionRect.width;
    const { y, height } = entry;
    const hasBox = y !== undefined && height !== undefined;
    const top = hasBox
      ? regionRect.top + y * regionRect.height
      : regionRect.top;
    const bottom = hasBox
      ? top + height * regionRect.height
      : regionRect.top + regionRect.height;
    if (entry.keep && entry.empty === true) {
      if (!hasBox) continue;
      const rect = outwards(
        {
          left: left - padX,
          top: top - padY,
          right: right + padX,
          bottom: bottom + padY,
        },
        photo,
      );
      if (rect !== undefined) held.push(rect);
    } else {
      const rect = outwards({ left, top, right, bottom }, photo);
      if (rect !== undefined) winning.push(rect);
    }
  }
  return { held, winning };
}
