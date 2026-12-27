import { z } from "zod";
import type { FractionBox } from "./fixture-box.ts";
import type { Region } from "./schemas.ts";
import { CollectionIdSchema } from "./vocab.ts";

export const MIN_SIGN_SIZE = 0.02;
export const MAX_SIGN_SIZE = 0.12;
export const DEFAULT_SIGN_SIZE = 0.05;
/** How far past the frame a sign may reach on its left, right and top, as a fraction of the photo. */
export const SIGN_REACH = 0.06;
const unit = z.number().min(0).max(1);
const sizeInRange = z.number().min(MIN_SIGN_SIZE).max(MAX_SIGN_SIZE);

/**
 * x, y: the centre, as fractions of the photo. size: the side of the square with the sign's
 * area, as a fraction of the photo's width.
 */
export const SignSchema = z.object({
  x: unit,
  y: unit,
  size: sizeInRange,
  shown: z.boolean(),
});
export type Sign = z.infer<typeof SignSchema>;
/** What a version had set in: the place and the brand whose wordmark it was. */
export const VersionSignSchema = z.object({
  collectionId: CollectionIdSchema,
  x: unit,
  y: unit,
  size: sizeInRange,
});
export type VersionSign = z.infer<typeof VersionSignSchema>;

const clamp = (n: number, low: number, high: number): number =>
  Math.min(Math.max(n, low), high);

/** The frame grown by SIGN_REACH on its left, right and top, cut to the photo. */
export function signBounds(region: Region): FractionBox {
  const left = Math.max(0, region.x - SIGN_REACH);
  const top = Math.max(0, region.y - SIGN_REACH);
  const right = Math.min(1, region.x + region.width + SIGN_REACH);
  return {
    left,
    top,
    width: right - left,
    height: region.y + region.height - top,
  };
}

/**
 * The box the sketch draws and the render sets in, in fractions of the photo. `size` is the side
 * of the square with the sign's area, so the width follows from the wordmark's `aspect` and the
 * height from that and the photo's ratio. A box larger than `signBounds` is scaled down, both
 * sides by the same factor, until it fits; the centre is then pulled in until the whole box lies
 * in the bounds.
 */
export function signBox(
  place: Pick<Sign, "x" | "y" | "size">,
  region: Region,
  aspect: number,
  photoAspect: number,
): FractionBox {
  const bounds = signBounds(region);
  const wanted = place.size * Math.sqrt(aspect);
  const wantedHeight = (wanted * photoAspect) / aspect;
  const scale = Math.min(
    1,
    bounds.width / wanted,
    bounds.height / wantedHeight,
  );
  const width = wanted * scale;
  const height = wantedHeight * scale;
  return {
    left: clamp(
      place.x - width / 2,
      bounds.left,
      bounds.left + bounds.width - width,
    ),
    top: clamp(
      place.y - height / 2,
      bounds.top,
      bounds.top + bounds.height - height,
    ),
    width,
    height,
  };
}

/** The sign with its centre moved to `to`, as far as `signBox` lets it go. */
export function moveSign(
  sign: Sign,
  to: { readonly x: number; readonly y: number },
  region: Region,
  aspect: number,
  photoAspect: number,
): Sign {
  const box = signBox(
    { x: to.x, y: to.y, size: sign.size },
    region,
    aspect,
    photoAspect,
  );
  return { ...sign, x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** A first sign: centred on the frame, a tenth of its height below its top edge, shown. */
export function defaultSign(region: Region): Sign {
  return {
    x: region.x + region.width / 2,
    y: region.y + region.height * 0.1,
    size: DEFAULT_SIGN_SIZE,
    shown: true,
  };
}
