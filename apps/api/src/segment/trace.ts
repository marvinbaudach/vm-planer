/** A corner of the pixel grid: `x` in `0..width`, `y` in `0..height`. */
export type GridPoint = readonly [x: number, y: number];

/** One part (or hole) of a mask: its pixel count and the corners of its outer border. */
export type TracedPart = {
  readonly pixels: number;
  readonly ring: readonly GridPoint[];
};

/** Heading of the border walk: east, south, west, north (clockwise). */
const HEADINGS: readonly GridPoint[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const EAST = 0;
const NEIGHBOURS_4: readonly GridPoint[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];
const NEIGHBOURS: readonly GridPoint[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];
/** A border walk crosses at most four grid edges per pixel. */
const STEP_LIMIT_PER_PIXEL = 4;

/**
 * The outer border of every 8-connected part of `mask` (row-major, non-zero =
 * object), largest part first. Holes are left to `traceHoles`; a part inside a
 * hole is a part of its own. Each ring runs clockwise on the pixel-corner grid
 * and lists only the corners where the border turns; its first point is the
 * top-left corner of the part's first pixel in reading order.
 */
export function traceParts(
  mask: Uint8Array,
  width: number,
  height: number,
): TracedPart[] {
  if (mask.length !== width * height) {
    throw new RangeError("Mask length does not match width * height");
  }
  const parts: TracedPart[] = [];
  const seen = new Uint8Array(mask.length);
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] === 0 || seen[start] === 1) continue;
    const pixels = markPart(mask, seen, width, height, start);
    parts.push({
      pixels,
      ring: walkBorder(
        (x, y) => inside(width, height, x, y) && mask[y * width + x] !== 0,
        true,
        width,
        height,
        start % width,
        Math.floor(start / width),
      ),
    });
  }
  return parts.sort((a, b) => b.pixels - a.pixels);
}

/**
 * The border of every hole of `mask`, largest first: a 4-connected stretch of
 * background that does not reach the image edge (the dual of the 8-connected
 * parts, so a diagonal gap in a thin outline does not open its inside). `pixels`
 * counts the background pixels of the hole. Rings are traced like those of
 * `traceParts`; a part inside a hole is not part of the hole's ring.
 */
export function traceHoles(
  mask: Uint8Array,
  width: number,
  height: number,
): TracedPart[] {
  if (mask.length !== width * height) {
    throw new RangeError("Mask length does not match width * height");
  }
  // 0 = object or not yet seen, otherwise the number of the background stretch.
  const label = new Int32Array(mask.length);
  const holes: TracedPart[] = [];
  let count = 0;
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== 0 || label[start] !== 0) continue;
    count += 1;
    const { pixels, touchesEdge } = labelBackground(
      mask,
      label,
      count,
      width,
      height,
      start,
    );
    if (touchesEdge) continue;
    const id = count;
    holes.push({
      pixels,
      ring: walkBorder(
        (x, y) => inside(width, height, x, y) && label[y * width + x] === id,
        false,
        width,
        height,
        start % width,
        Math.floor(start / width),
      ),
    });
  }
  return holes.sort((a, b) => b.pixels - a.pixels);
}

const inside = (width: number, height: number, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < width && y < height;

/** Flood fill over 4-connected background from `start`, writing `id` into `label`. */
function labelBackground(
  mask: Uint8Array,
  label: Int32Array,
  id: number,
  width: number,
  height: number,
  start: number,
): { pixels: number; touchesEdge: boolean } {
  const stack = [start];
  label[start] = id;
  let pixels = 0;
  let touchesEdge = false;
  for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
    pixels += 1;
    const x = at % width;
    const y = Math.floor(at / width);
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
      touchesEdge = true;
    }
    for (const [dx, dy] of NEIGHBOURS_4) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inside(width, height, nx, ny)) continue;
      const next = ny * width + nx;
      if (mask[next] !== 0 || label[next] !== 0) continue;
      label[next] = id;
      stack.push(next);
    }
  }
  return { pixels, touchesEdge };
}

/** Flood fill from `start` over 8-connected neighbours; returns the part's pixel count. */
function markPart(
  mask: Uint8Array,
  seen: Uint8Array,
  width: number,
  height: number,
  start: number,
): number {
  const stack = [start];
  seen[start] = 1;
  let pixels = 0;
  for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
    pixels += 1;
    const x = at % width;
    const y = Math.floor(at / width);
    for (const [dx, dy] of NEIGHBOURS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const next = ny * width + nx;
      if (mask[next] === 0 || seen[next] === 1) continue;
      seen[next] = 1;
      stack.push(next);
    }
  }
  return pixels;
}

/**
 * Walks the border of the region (the pixels for which `filled` is true) whose
 * first pixel in reading order is `(px, py)`, keeping the region on the
 * right-hand side. At each corner it looks at the two pixels ahead: ahead-left
 * set turns left (when `diagonal`, so pixels that touch only diagonally stay
 * one region; otherwise only if ahead-right is set too), else ahead-right set
 * goes straight, else turn right. The start corner is always a turn, and no
 * other visit of it heads east.
 */
function walkBorder(
  filled: (x: number, y: number) => boolean,
  diagonal: boolean,
  width: number,
  height: number,
  px: number,
  py: number,
): GridPoint[] {
  // The pixels around corner (x, y): north-east (x, y-1), south-east (x, y),
  // south-west (x-1, y), north-west (x-1, y-1). Indexed by heading E, S, W, N.
  const aheadLeft = (x: number, y: number, heading: number): boolean =>
    [filled(x, y - 1), filled(x, y), filled(x - 1, y), filled(x - 1, y - 1)][
      heading
    ] === true;
  const aheadRight = (x: number, y: number, heading: number): boolean =>
    [filled(x, y), filled(x - 1, y), filled(x - 1, y - 1), filled(x, y - 1)][
      heading
    ] === true;
  const ring: GridPoint[] = [[px, py]];
  const limit = STEP_LIMIT_PER_PIXEL * width * height + STEP_LIMIT_PER_PIXEL;
  let x = px;
  let y = py;
  let heading = EAST;
  for (let step = 0; step < limit; step += 1) {
    const [dx, dy] = HEADINGS[heading] as GridPoint;
    x += dx;
    y += dy;
    const right = aheadRight(x, y, heading);
    const next =
      aheadLeft(x, y, heading) && (diagonal || right)
        ? (heading + 3) % 4
        : right
          ? heading
          : (heading + 1) % 4;
    if (x === px && y === py && next === EAST) return ring;
    if (next !== heading) ring.push([x, y]);
    heading = next;
  }
  throw new Error("The border walk did not close.");
}
