import type { Box } from "../step2/geometry.ts";
import { CORNER, cornerColour, SOLID_ABOVE } from "./sketch-cutout.ts";

/** Where the backdrop is, row by row: 1 for a backdrop pixel, 0 for the garment. */
export type Mask = {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
};

/**
 * A window with a larger backdrop share than this is no fabric: a sliver of the photo's backdrop at
 * its edge would show as a grey wedge once the crop is squeezed into a flat parcel.
 */
export const SOLID_BELOW = 0.001;
/** The windows tried along each axis, from the first to the last position inside the garment. */
const STEPS = 13;
/** The window is tried at these shares of its planned size, the planned size first. */
const SCALES = [1, 0.85, 0.7];
/** The smallest window tried, as a share of the planned one's area. */
const SMALLEST_AREA = Math.min(...SCALES) ** 2;

const CHANNELS = 4;
/** A pixel this transparent or less (a knocked-out one) counts as backdrop. */
const BACKDROP_BELOW = 32;

/**
 * Marks the backdrop-coloured patches the knock-out could not reach, as it floods in from the
 * photo's border only: those that alone could push a window of the planned size, at its smallest
 * tried scale, over `SOLID_BELOW` (a smaller one cannot change what `solidWindow` decides).
 * `data` is changed.
 *
 * Known limit: a patch is told by its colour only, so a connected area of fabric close to the
 * backdrop grey (a pale stripe, grey flannel) that the border flood cannot reach reads as a gap;
 * the parcel then shrinks, moves or falls back to its swatch.
 */
function markEnclosedGaps(
  data: Uint8Array,
  knocked: Uint8ClampedArray,
  width: number,
  bounds: { x: number; y: number; width: number; height: number },
  planned: Box,
): void {
  const height = knocked.length / CHANNELS / width;
  if (width < CORNER || height < CORNER) {
    return;
  }
  const [r, g, b] = cornerColour(knocked, width, height);
  const area = bounds.width * bounds.height;
  const smallestGap =
    SOLID_BELOW * planned.width * planned.height * SMALLEST_AREA * area;
  const isBackdrop = (at: number): boolean => {
    const x = at % bounds.width;
    const pixel =
      ((bounds.y + (at - x) / bounds.width) * width + bounds.x + x) * CHANNELS;
    return (
      Math.hypot(
        (knocked[pixel] ?? 0) - r,
        (knocked[pixel + 1] ?? 0) - g,
        (knocked[pixel + 2] ?? 0) - b,
      ) < SOLID_ABOVE
    );
  };
  const seen = new Uint8Array(area);
  for (let start = 0; start < area; start++) {
    if (seen[start] === 1 || data[start] === 1) {
      continue;
    }
    seen[start] = 1;
    if (!isBackdrop(start)) {
      continue;
    }
    const patch = [start];
    for (let next = 0; next < patch.length; next++) {
      const at = patch[next] ?? 0;
      const x = at % bounds.width;
      const around = [
        x > 0 ? at - 1 : -1,
        x < bounds.width - 1 ? at + 1 : -1,
        at - bounds.width,
        at + bounds.width,
      ];
      for (const to of around) {
        if (to >= 0 && to < area && seen[to] === 0 && data[to] === 0) {
          seen[to] = 1;
          if (isBackdrop(to)) {
            patch.push(to);
          }
        }
      }
    }
    if (patch.length > smallestGap) {
      for (const at of patch) {
        data[at] = 1;
      }
    }
  }
}

/**
 * The backdrop of a garment's bounds, from the RGBA pixels the knock-out left: what it made
 * (nearly) transparent, and the gaps it could not reach that matter for a window of the `planned`
 * size. A pixel it half cleared, like a pale stripe, is still fabric.
 */
export function backdropMask(
  knocked: Uint8ClampedArray,
  width: number,
  bounds: { x: number; y: number; width: number; height: number },
  planned: Box,
): Mask {
  const data = new Uint8Array(bounds.width * bounds.height);
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const alpha =
        knocked[((bounds.y + y) * width + bounds.x + x) * CHANNELS + 3] ?? 0;
      data[y * bounds.width + x] = alpha < BACKDROP_BELOW ? 1 : 0;
    }
  }
  markEnclosedGaps(data, knocked, width, bounds, planned);
  return { data, width: bounds.width, height: bounds.height };
}

/** The backdrop pixels in every rectangle, by one pass: `sums[y][x]` counts those above and left of it. */
function sumsOf(mask: Mask): Uint32Array {
  const stride = mask.width + 1;
  const sums = new Uint32Array(stride * (mask.height + 1));
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      sums[(y + 1) * stride + x + 1] =
        (mask.data[y * mask.width + x] ?? 0) +
        (sums[y * stride + x + 1] ?? 0) +
        (sums[(y + 1) * stride + x] ?? 0) -
        (sums[y * stride + x] ?? 0);
    }
  }
  return sums;
}

/** `STEPS` positions from 0 to `room`, with `planned` among them. */
function positions(room: number, planned: number): number[] {
  const spread = Array.from(
    { length: STEPS },
    (_, step) => (room * step) / (STEPS - 1),
  );
  return [planned, ...spread.filter((at) => at !== planned)];
}

/**
 * The window of fabric a parcel is filled from, as fractions of the garment's bounds: `planned`
 * where it is solid; otherwise the window of the same size, moved sideways and up or down inside
 * the bounds, with the least backdrop; failing that the same at a smaller size (a garment cut apart
 * by a gap, or narrow where it curves in); `null` when none is solid. A tie goes to the first found.
 */
export function solidWindow(mask: Mask, planned: Box): Box | null {
  const sums = sumsOf(mask);
  const stride = mask.width + 1;
  const share = (box: Box): number => {
    const x0 = Math.round(box.left * mask.width);
    const y0 = Math.round(box.top * mask.height);
    const x1 = Math.min(
      Math.round((box.left + box.width) * mask.width),
      mask.width,
    );
    const y1 = Math.min(
      Math.round((box.top + box.height) * mask.height),
      mask.height,
    );
    const area = (x1 - x0) * (y1 - y0);
    if (area <= 0) {
      return 1;
    }
    const count =
      (sums[y1 * stride + x1] ?? 0) -
      (sums[y0 * stride + x1] ?? 0) -
      (sums[y1 * stride + x0] ?? 0) +
      (sums[y0 * stride + x0] ?? 0);
    return count / area;
  };
  for (const scale of SCALES) {
    const size = {
      width: planned.width * scale,
      height: planned.height * scale,
    };
    // The planned window shrinks towards its own centre.
    const home = {
      left: planned.left + (planned.width - size.width) / 2,
      top: planned.top + (planned.height - size.height) / 2,
    };
    const kept = { ...size, ...home };
    if (share(kept) <= SOLID_BELOW) {
      return kept;
    }
    let best: { box: Box; share: number } | null = null;
    for (const top of positions(Math.max(1 - size.height, 0), home.top)) {
      for (const left of positions(Math.max(1 - size.width, 0), home.left)) {
        const box = { ...size, left, top };
        const boxShare = share(box);
        if (best === null || boxShare < best.share) {
          best = { box, share: boxShare };
        }
      }
    }
    if (best !== null && best.share <= SOLID_BELOW) {
      return best.box;
    }
  }
  return null;
}
