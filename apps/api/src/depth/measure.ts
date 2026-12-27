import type { Depth, Region } from "@vm-planner/wall";
import type { OutlineBox } from "../segment/types.ts";
import {
  FIXTURE_PERCENTILE,
  FRONT_THRESHOLD,
  WALL_PERCENTILE,
} from "./config.ts";

/** Nearness per cell, row by row, scaled to 0..1 over the whole photo (1 = near). */
export type NearnessMap = {
  readonly data: Float32Array;
  readonly width: number;
  readonly height: number;
};

/**
 * Scales the model's raw output min-max to 0..1 over the whole map. A flat map
 * (no difference to scale) becomes all zeros.
 */
export function scaleNearness(
  raw: Float32Array,
  width: number,
  height: number,
): NearnessMap {
  let min = Infinity;
  let max = -Infinity;
  for (const value of raw) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const span = max - min;
  const data = new Float32Array(raw.length);
  if (Number.isFinite(span) && span > 0) {
    for (let index = 0; index < raw.length; index += 1) {
      data[index] = ((raw[index] ?? min) - min) / span;
    }
  }
  return { data, width, height };
}

/** The `p`-th percentile (0..100) of `values`, interpolated linearly between ranks as numpy does. */
export function percentile(values: ArrayLike<number>, p: number): number {
  if (values.length === 0) return NaN;
  const sorted = Float64Array.from(values).sort();
  const rank = ((sorted.length - 1) * p) / 100;
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  const lower = sorted[low] ?? NaN;
  const upper = sorted[high] ?? NaN;
  return lower + (upper - lower) * (rank - low);
}

/** The cells `from..to` (fractions) cover on an axis of `size` cells: at least one, clamped to the axis; empty when it lies outside. */
function span(from: number, to: number, size: number): [number, number] {
  const start = Math.floor(from * size);
  const end = Math.min(Math.max(start + 1, Math.floor(to * size)), size);
  return [Math.max(start, 0), end];
}

/** How many cells the rows and columns `span` gave cover. */
function cellCount(
  [row0, row1]: [number, number],
  [col0, col1]: [number, number],
): number {
  return Math.max(row1 - row0, 0) * Math.max(col1 - col0, 0);
}

/** Every cell of the rows `row0..row1` and columns `col0..col1` (exclusive ends) of `map`, in row-major order. */
function cellsOf(
  map: NearnessMap,
  [row0, row1]: [number, number],
  [col0, col1]: [number, number],
): Float64Array {
  const cells = new Float64Array(cellCount([row0, row1], [col0, col1]));
  let at = 0;
  for (let row = row0; row < row1; row += 1) {
    for (let col = col0; col < col1; col += 1) {
      cells[at] = map.data[row * map.width + col] ?? 0;
      at += 1;
    }
  }
  return cells;
}

/** The wall percentiles already computed in one `BoxDepths` call, by column range. */
export type WallCache = Map<string, number>;

/**
 * How much nearer the fixture in `box` (fractions of `region`) is than the wall
 * behind it: its 75th percentile of nearness minus the 10th percentile over the
 * region's full height in the box's columns, clipped to the region. `undefined`
 * when the box lies outside the region's columns. Boxes in the same columns
 * share one wall reference when they pass the same `wallCache`.
 */
export function depthMargin(
  map: NearnessMap,
  region: Region,
  box: OutlineBox,
  wallCache: WallCache = new Map(),
): number | undefined {
  const x0 = region.x + box.x * region.width;
  const x1 = region.x + (box.x + box.width) * region.width;
  const y0 = region.y + box.y * region.height;
  const y1 = region.y + (box.y + box.height) * region.height;
  const wallX0 = Math.max(x0, region.x);
  const wallX1 = Math.min(x1, region.x + region.width);
  if (wallX1 <= wallX0) return undefined;
  const fixtureRows = span(y0, y1, map.height);
  const fixtureCols = span(x0, x1, map.width);
  const wallRows = span(region.y, region.y + region.height, map.height);
  const wallCols = span(wallX0, wallX1, map.width);
  if (
    cellCount(fixtureRows, fixtureCols) === 0 ||
    cellCount(wallRows, wallCols) === 0
  ) {
    return undefined;
  }
  const wallKey = `${String(wallCols[0])}:${String(wallCols[1])}`;
  let wall = wallCache.get(wallKey);
  if (wall === undefined) {
    wall = percentile(cellsOf(map, wallRows, wallCols), WALL_PERCENTILE);
    wallCache.set(wallKey, wall);
  }
  return (
    percentile(cellsOf(map, fixtureRows, fixtureCols), FIXTURE_PERCENTILE) -
    wall
  );
}

/** `front` or `wall` for the fixture in `box`, or `undefined` when it cannot be measured. */
export function measureDepth(
  map: NearnessMap,
  region: Region,
  box: OutlineBox,
  wallCache?: WallCache,
): Depth | undefined {
  const margin = depthMargin(map, region, box, wallCache);
  if (margin === undefined) return undefined;
  return margin > FRONT_THRESHOLD ? "front" : "wall";
}
