import { openImage } from "../image/open.ts";
import { readImageSize } from "../image/region.ts";
import type { ImageSize, PixelRect } from "../image/region.ts";

/**
 * Where a point of the crop lies in the model's result, per axis and in
 * shares of the side (0 = first edge, 1 = last): `result = scale * crop + offset`.
 */
export type AxisMap = { readonly scale: number; readonly offset: number };
export type Alignment = { readonly x: AxisMap; readonly y: AxisMap };

export type AlignedRender = {
  /** The part of the result that shows the crop, scaled to `rect`. */
  readonly render: Buffer;
  /** Where that part belongs in the photo: `cropRect` or a rectangle inside it. */
  readonly rect: PixelRect; /** The map that was found, for the log. */
  readonly alignment: Alignment;
};

type Level = {
  /** Both images are compared at `size` x `size` pixels. */
  readonly size: number;
  /** The scale is searched this far around the current one, in these steps. */
  readonly scaleReach: number;
  readonly scaleStep: number;
  /** The offset is searched this many pixels of `size` around the current one. */
  readonly offsetReach: number;
};

/** Coarse to fine: the first level finds the map, the others sharpen it. */
const LEVELS: readonly Level[] = [
  { size: 128, scaleReach: 0.12, scaleStep: 0.01, offsetReach: 13 },
  { size: 384, scaleReach: 0.01, scaleStep: 0.0025, offsetReach: 3 },
  { size: 1024, scaleReach: 0.003, scaleStep: 0.001, offsetReach: 3 },
];
/** Each level settles the rows, then the columns, this many times. */
const ROUNDS_PER_LEVEL = 2;
/** A candidate must leave this share of the crop covered by the result. */
const MIN_OVERLAP = 0.7;
/** Below this correlation the result does not show the crop's room: no alignment. */
const MIN_CORRELATION = 0.3;
const IDENTITY: AxisMap = { scale: 1, offset: 0 };

async function grey(image: Uint8Array, size: number): Promise<Uint8Array> {
  return (await openImage(image))
    .rotate()
    .greyscale()
    .resize(size, size, { fit: "fill" })
    .raw()
    .toBuffer();
}

/** For every pixel index of the crop the index in the result, or -1 outside it. */
function indexMap(map: AxisMap, size: number): Int32Array {
  const indices = new Int32Array(size);
  for (let i = 0; i < size; i += 1) {
    const at = Math.floor((map.scale * ((i + 0.5) / size) + map.offset) * size);
    indices[i] = at >= 0 && at < size ? at : -1;
  }
  return indices;
}

/** Correlation of the crop and the mapped result over their overlap; -1 when that is too small. */
function correlation(
  crop: Uint8Array,
  result: Uint8Array,
  size: number,
  columns: Int32Array,
  rows: Int32Array,
): number {
  let count = 0;
  let sumA = 0;
  let sumB = 0;
  let sumAB = 0;
  let sumAA = 0;
  let sumBB = 0;
  for (let y = 0; y < size; y += 1) {
    const row = rows[y] ?? -1;
    if (row < 0) continue;
    for (let x = 0; x < size; x += 1) {
      const column = columns[x] ?? -1;
      if (column < 0) continue;
      const a = crop[y * size + x] ?? 0;
      const b = result[row * size + column] ?? 0;
      count += 1;
      sumA += a;
      sumB += b;
      sumAB += a * b;
      sumAA += a * a;
      sumBB += b * b;
    }
  }
  if (count < MIN_OVERLAP * size * size) return -1;
  const varianceA = sumAA - (sumA * sumA) / count;
  const varianceB = sumBB - (sumB * sumB) / count;
  if (varianceA <= 0 || varianceB <= 0) return -1;
  return (sumAB - (sumA * sumB) / count) / Math.sqrt(varianceA * varianceB);
}

type Scored = { readonly map: AxisMap; readonly score: number };

/** The best map of one axis around `start`, the other axis held at `fixed`. */
function searchAxis(
  score: (candidate: Int32Array) => number,
  start: AxisMap,
  level: Level,
): Scored {
  let best: Scored = { map: start, score: score(indexMap(start, level.size)) };
  const scaleSteps = Math.round(level.scaleReach / level.scaleStep);
  for (let s = -scaleSteps; s <= scaleSteps; s += 1) {
    for (let o = -level.offsetReach; o <= level.offsetReach; o += 1) {
      const map = {
        scale: start.scale + s * level.scaleStep,
        offset: start.offset + o / level.size,
      };
      const value = score(indexMap(map, level.size));
      if (value > best.score) best = { map, score: value };
    }
  }
  return best;
}

/**
 * Finds where the crop lies in the model's result. Image models return the
 * room slightly stretched and shifted (measured on 26 Nov 2026: about 5 %
 * taller, 70 px up at the top edge of a 1360 px crop), which shows as broken
 * lines where the render meets the photo. Both images are compared in grey
 * at a few sizes; each axis has its own scale and offset. Undefined when the
 * result does not correlate with the crop.
 */
export async function estimateAlignment(
  crop: Uint8Array,
  result: Uint8Array,
): Promise<Alignment | undefined> {
  let x = IDENTITY;
  let y = IDENTITY;
  let found = -1;
  for (const level of LEVELS) {
    const [a, b] = await Promise.all([
      grey(crop, level.size),
      grey(result, level.size),
    ]);
    for (let round = 0; round < ROUNDS_PER_LEVEL; round += 1) {
      const columns = indexMap(x, level.size);
      y = searchAxis(
        (rows) => correlation(a, b, level.size, columns, rows),
        y,
        level,
      ).map;
      const rows = indexMap(y, level.size);
      const best = searchAxis(
        (candidate) => correlation(a, b, level.size, candidate, rows),
        x,
        level,
      );
      x = best.map;
      found = best.score;
    }
  }
  return found >= MIN_CORRELATION ? { x, y } : undefined;
}

type Span = {
  /** First pixel and length in the result. */
  readonly from: number;
  readonly length: number;
  /** First pixel and length in the crop. */
  readonly to: number;
  readonly size: number;
};

/** The stretch of one axis that both the crop and the result cover. */
function span(map: AxisMap, cropSide: number, resultSide: number): Span {
  const first = Math.max(0, -map.offset / map.scale);
  const last = Math.min(1, (1 - map.offset) / map.scale);
  const to = Math.ceil(first * cropSide);
  const end = Math.floor(last * cropSide);
  const from = Math.max(
    0,
    Math.round((map.scale * (to / cropSide) + map.offset) * resultSide),
  );
  const until = Math.min(
    resultSide,
    Math.round((map.scale * (end / cropSide) + map.offset) * resultSide),
  );
  return { from, length: until - from, to, size: end - to };
}

/**
 * The model's result laid onto the crop: the part of it that shows the crop,
 * scaled so that the room lies where it lies in the photo. Where the result
 * has moved the room out of its own picture, `rect` is smaller than
 * `cropRect` and the photo stays as it is. Undefined when no alignment was
 * found, or when the aligned part would not cover all of `regionRect` (the
 * frame must be the render's throughout).
 */
export async function alignRender(
  crop: Uint8Array,
  result: Uint8Array,
  cropRect: PixelRect,
  regionRect: PixelRect,
): Promise<AlignedRender | undefined> {
  const alignment = await estimateAlignment(crop, result);
  if (alignment === undefined) return undefined;
  const resultSize: ImageSize = await readImageSize(result);
  const across = span(alignment.x, cropRect.width, resultSize.width);
  const down = span(alignment.y, cropRect.height, resultSize.height);
  if (
    across.length <= 0 ||
    down.length <= 0 ||
    across.size <= 0 ||
    down.size <= 0
  ) {
    return undefined;
  }
  const rect: PixelRect = {
    left: cropRect.left + across.to,
    top: cropRect.top + down.to,
    width: across.size,
    height: down.size,
  };
  if (!contains(rect, regionRect)) return undefined;
  const render = await (
    await openImage(result)
  )
    .rotate()
    .extract({
      left: across.from,
      top: down.from,
      width: across.length,
      height: down.length,
    })
    .resize(across.size, down.size, { fit: "fill" })
    .png()
    .toBuffer();
  return { render, rect, alignment };
}

function contains(outer: PixelRect, inner: PixelRect): boolean {
  return (
    outer.left <= inner.left &&
    outer.top <= inner.top &&
    outer.left + outer.width >= inner.left + inner.width &&
    outer.top + outer.height >= inner.top + inner.height
  );
}
