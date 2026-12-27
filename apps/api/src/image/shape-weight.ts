import type { ImageSize } from "./region.ts";

/** A closed polygon in pixel coordinates of a grid; the edge from the last point closes it. */
export type Polygon = readonly (readonly [number, number])[];

/** The sides of the grid that lie on the photo's border: an edge on one is not feathered. */
export type OpenSides = {
  readonly left: boolean;
  readonly top: boolean;
  readonly right: boolean;
  readonly bottom: boolean;
};

/** An edge this close to a side of the grid counts as lying on it. */
const SIDE_TOLERANCE_PX = 1e-6;
const MIN_POLYGON_POINTS = 3;

type Edge = {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
};

const edgesOf = (polygon: Polygon): Edge[] =>
  polygon.map(([x0, y0], i) => {
    const [x1, y1] = polygon[(i + 1) % polygon.length] as readonly [
      number,
      number,
    ];
    return { x0, y0, x1, y1 };
  });

const near = (a: number, b: number): boolean =>
  Math.abs(a - b) <= SIDE_TOLERANCE_PX;

const onOpenSide = (edge: Edge, size: ImageSize, open: OpenSides): boolean =>
  (open.left && near(edge.x0, 0) && near(edge.x1, 0)) ||
  (open.right && near(edge.x0, size.width) && near(edge.x1, size.width)) ||
  (open.top && near(edge.y0, 0) && near(edge.y1, 0)) ||
  (open.bottom && near(edge.y0, size.height) && near(edge.y1, size.height));

function checkPolygon(polygon: Polygon): void {
  if (polygon.length < MIN_POLYGON_POINTS) {
    throw new RangeError("A polygon needs at least 3 points");
  }
}

/** Marks the pixels whose centre lies inside the polygon (even-odd), row by row. */
function fillInside(size: ImageSize, edges: readonly Edge[]): Uint8Array {
  const { width, height } = size;
  const inside = new Uint8Array(width * height);
  const crossings: number[] = [];
  for (let y = 0; y < height; y += 1) {
    const yc = y + 0.5;
    crossings.length = 0;
    for (const e of edges) {
      if (e.y0 > yc !== e.y1 > yc) {
        crossings.push(e.x0 + ((yc - e.y0) * (e.x1 - e.x0)) / (e.y1 - e.y0));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil((crossings[k] as number) - 0.5));
      const to = Math.min(width, Math.ceil((crossings[k + 1] as number) - 0.5));
      inside.fill(1, y * width + from, y * width + Math.max(from, to));
    }
  }
  return inside;
}

/** Distance from the point to the closed segment. */
function distanceToEdge(px: number, py: number, e: Edge): number {
  const dx = e.x1 - e.x0;
  const dy = e.y1 - e.y0;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.min(
          1,
          Math.max(0, ((px - e.x0) * dx + (py - e.y0) * dy) / lengthSquared),
        );
  return Math.hypot(px - (e.x0 + t * dx), py - (e.y0 + t * dy));
}

/**
 * For every pixel, the distance from its centre to the nearest of `edges`, capped at `capPx`.
 * Only the pixels within `capPx` of an edge are looked at, row by row.
 */
function nearestEdgeDistance(
  size: ImageSize,
  edges: readonly Edge[],
  capPx: number,
): Float32Array {
  const { width, height } = size;
  const distance = new Float32Array(width * height).fill(capPx);
  for (let y = 0; y < height; y += 1) {
    const yc = y + 0.5;
    for (const e of edges) {
      const lowY = Math.min(e.y0, e.y1);
      const highY = Math.max(e.y0, e.y1);
      if (highY < yc - capPx || lowY > yc + capPx) {
        continue;
      }
      // The part of the edge inside this row's band, as an x interval.
      const dy = e.y1 - e.y0;
      let xa = e.x0;
      let xb = e.x1;
      if (dy !== 0) {
        const ta = Math.min(1, Math.max(0, (yc - capPx - e.y0) / dy));
        const tb = Math.min(1, Math.max(0, (yc + capPx - e.y0) / dy));
        xa = e.x0 + ta * (e.x1 - e.x0);
        xb = e.x0 + tb * (e.x1 - e.x0);
      }
      const from = Math.max(0, Math.floor(Math.min(xa, xb) - capPx));
      const to = Math.min(width - 1, Math.ceil(Math.max(xa, xb) + capPx));
      for (let x = from; x <= to; x += 1) {
        const d = distanceToEdge(x + 0.5, yc, e);
        const at = y * width + x;
        if (d < (distance[at] as number)) {
          distance[at] = d;
        }
      }
    }
  }
  return distance;
}

/**
 * Weights for laying something in through a polygon: 0 outside it; inside, rising with the
 * distance from the nearest edge to 1 at `featherPx`, the same ramp as `pasteBack`'s sides
 * (the pixel row against an edge weighs half a pixel over `featherPx`). An edge that lies on an
 * open side of the grid does not count, so nothing fades towards the photo's border. A
 * `featherPx` of 0 gives a hard mask. `size` is the grid, one weight per pixel, row by row.
 */
export function insideWeights(
  size: ImageSize,
  polygon: Polygon,
  featherPx: number,
  openSides: OpenSides,
): Float32Array {
  checkPolygon(polygon);
  const edges = edgesOf(polygon);
  const inside = fillInside(size, edges);
  const weights = new Float32Array(inside.length);
  if (featherPx <= 0) {
    for (let i = 0; i < inside.length; i += 1) {
      weights[i] = inside[i] as number;
    }
    return weights;
  }
  const fading = edges.filter((edge) => !onOpenSide(edge, size, openSides));
  const distance = nearestEdgeDistance(size, fading, featherPx);
  for (let i = 0; i < inside.length; i += 1) {
    weights[i] = inside[i] === 1 ? (distance[i] as number) / featherPx : 0;
  }
  return weights;
}

/**
 * Weights for the part of a grid that lies outside a polygon: 1 inside it; outside, 1 minus the
 * distance to the polygon over `featherPx`, not below 0. A `featherPx` of 0 gives a hard mask.
 */
export function outsideWeights(
  size: ImageSize,
  polygon: Polygon,
  featherPx: number,
): Float32Array {
  checkPolygon(polygon);
  const edges = edgesOf(polygon);
  const inside = fillInside(size, edges);
  const weights = new Float32Array(inside.length);
  const distance =
    featherPx > 0 ? nearestEdgeDistance(size, edges, featherPx) : null;
  for (let i = 0; i < inside.length; i += 1) {
    weights[i] =
      inside[i] === 1
        ? 1
        : distance === null
          ? 0
          : Math.max(0, 1 - (distance[i] as number) / featherPx);
  }
  return weights;
}
