import type { Region } from "./schemas.ts";

/** A point on the photo; both coordinates are fractions of the photo's sides, 0 to 1. */
export type Point = {
  readonly x: number;
  readonly y: number;
};

export type Corner = "nw" | "ne" | "sw" | "se";

/** The smallest side of a frame, as a fraction of the photo. */
export const MIN_REGION_SIZE = 0.05;

const clampUnit = (value: number): number => Math.min(Math.max(value, 0), 1);

const isFinitePoint = (point: Point): boolean =>
  Number.isFinite(point.x) && Number.isFinite(point.y);

/**
 * The frame spanned by two points, in any drag direction. Both points are clamped into the
 * photo. A frame below the minimum in either direction, or a point that is not a number,
 * gives `null`.
 */
export function regionFromPoints(a: Point, b: Point): Region | null {
  if (!isFinitePoint(a) || !isFinitePoint(b)) {
    return null;
  }
  const left = clampUnit(Math.min(a.x, b.x));
  const right = clampUnit(Math.max(a.x, b.x));
  const top = clampUnit(Math.min(a.y, b.y));
  const bottom = clampUnit(Math.max(a.y, b.y));
  if (right - left < MIN_REGION_SIZE || bottom - top < MIN_REGION_SIZE) {
    return null;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** `value` pulled into `[low, high]`; the upper bound wins when the range is empty. */
const between = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

/**
 * Drags one corner to `point`; the opposite corner stays. The point is clamped into the photo
 * and so that the frame neither flips nor falls below the minimum. A point that is not a number
 * returns the input.
 */
export function moveCorner(
  region: Region,
  corner: Corner,
  point: Point,
): Region {
  if (!isFinitePoint(point)) {
    return region;
  }
  const px = clampUnit(point.x);
  const py = clampUnit(point.y);
  const right = region.x + region.width;
  const bottom = region.y + region.height;
  const movesWest = corner === "nw" || corner === "sw";
  const movesNorth = corner === "nw" || corner === "ne";

  const left = movesWest ? between(px, 0, right - MIN_REGION_SIZE) : region.x;
  const top = movesNorth ? between(py, 0, bottom - MIN_REGION_SIZE) : region.y;
  const newRight = movesWest
    ? right
    : between(px, region.x + MIN_REGION_SIZE, 1);
  const newBottom = movesNorth
    ? bottom
    : between(py, region.y + MIN_REGION_SIZE, 1);
  return {
    x: left,
    y: top,
    width: newRight - left,
    height: newBottom - top,
  };
}
