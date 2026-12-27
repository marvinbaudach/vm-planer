import { MIN_REGION_SIZE, type Point } from "./region.ts";
import {
  MAX_SHAPE_POINTS,
  MIN_SHAPE_POINTS,
  shapeArea,
  type Region,
} from "./schemas.ts";

/** One point of a shape, `[x, y]`. */
export type ShapePoint = readonly [number, number];

const MIN_AREA = MIN_REGION_SIZE * MIN_REGION_SIZE;

const clampUnit = (value: number): number => Math.min(Math.max(value, 0), 1);

const isFinitePoint = (point: Point): boolean =>
  Number.isFinite(point.x) && Number.isFinite(point.y);

/** The box's four corners, clockwise from the top left. */
const cornersOf = (box: Region): readonly ShapePoint[] => [
  [box.x, box.y],
  [box.x + box.width, box.y],
  [box.x + box.width, box.y + box.height],
  [box.x, box.y + box.height],
];

/** The shape's points in fractions of the photo: the stored shape, or the box's corners. */
export function shapeOf(region: Region): readonly ShapePoint[] {
  return region.shape ?? cornersOf(region);
}

/**
 * The shape in fractions of the box (the space of fixtures, detected boxes and outlines), or
 * `undefined` for a rectangle.
 */
export function frameShape(region: Region): ShapePoint[] | undefined {
  if (region.shape === undefined) {
    return undefined;
  }
  return region.shape.map(([px, py]) => [
    clampUnit((px - region.x) / region.width),
    clampUnit((py - region.y) / region.height),
  ]);
}

/** Even-odd test; `points` and `point` must be given in the same space. */
export function insideShape(
  points: readonly ShapePoint[],
  point: Point,
): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i] as ShapePoint;
    const [xj, yj] = points[j] as ShapePoint;
    if (
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** True when both frames have the same shape, or both have none. */
export function sameShape(a: Region, b: Region): boolean {
  if (a.shape === undefined || b.shape === undefined) {
    return a.shape === b.shape;
  }
  const other = b.shape;
  return (
    a.shape.length === other.length &&
    a.shape.every(([x, y], i) => {
      const o = other[i];
      return o !== undefined && o[0] === x && o[1] === y;
    })
  );
}

const cross = (o: ShapePoint, a: ShapePoint, b: ShapePoint): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const onSegment = (a: ShapePoint, b: ShapePoint, p: ShapePoint): boolean =>
  Math.min(a[0], b[0]) <= p[0] &&
  p[0] <= Math.max(a[0], b[0]) &&
  Math.min(a[1], b[1]) <= p[1] &&
  p[1] <= Math.max(a[1], b[1]);

/** Two closed segments share at least one point. */
function segmentsTouch(
  a: ShapePoint,
  b: ShapePoint,
  c: ShapePoint,
  d: ShapePoint,
): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (d1 * d2 < 0 && d3 * d4 < 0) {
    return true;
  }
  return (
    (d1 === 0 && onSegment(a, b, c)) ||
    (d2 === 0 && onSegment(a, b, d)) ||
    (d3 === 0 && onSegment(c, d, a)) ||
    (d4 === 0 && onSegment(c, d, b))
  );
}

/**
 * True when an edge crosses or touches another edge it does not neighbour, when a point is
 * repeated next to itself, or when two neighbouring edges fold back onto each other.
 */
function selfIntersects(points: readonly ShapePoint[]): boolean {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i] as ShapePoint;
    const b = points[(i + 1) % n] as ShapePoint;
    if (a[0] === b[0] && a[1] === b[1]) {
      return true;
    }
    const next = points[(i + 2) % n] as ShapePoint;
    const folds =
      cross(a, b, next) === 0 &&
      (b[0] - a[0]) * (next[0] - b[0]) + (b[1] - a[1]) * (next[1] - b[1]) < 0;
    if (folds) {
      return true;
    }
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) {
        continue;
      }
      const c = points[j] as ShapePoint;
      const d = points[(j + 1) % n] as ShapePoint;
      if (segmentsTouch(a, b, c, d)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * The region for these points: the bounding box plus the shape, or the plain box when the
 * points are the box's four corners. `null` for a polygon the rules refuse.
 */
function regionFromShape(points: readonly ShapePoint[]): Region | null {
  if (points.length < MIN_SHAPE_POINTS || points.length > MAX_SHAPE_POINTS) {
    return null;
  }
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(...xs) - x;
  const height = Math.max(...ys) - y;
  if (width < MIN_REGION_SIZE || height < MIN_REGION_SIZE) {
    return null;
  }
  if (shapeArea(points) < MIN_AREA || selfIntersects(points)) {
    return null;
  }
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);
  const isRectangle =
    points.length === 4 &&
    points.every(
      ([px, py]) => (px === x || px === right) && (py === y || py === bottom),
    );
  const box = { x, y, width, height };
  return isRectangle
    ? box
    : { ...box, shape: points.map(([px, py]) => [px, py]) };
}

const asPoint = (point: Point): ShapePoint => [
  clampUnit(point.x),
  clampUnit(point.y),
];

/**
 * Puts a new point on `edge` (the edge from point `edge` to the next) at `point`. The point is
 * clamped into the photo. `null` when the result breaks a rule of a shape.
 */
export function insertShapePoint(
  region: Region,
  edge: number,
  point: Point,
): Region | null {
  const points = shapeOf(region);
  if (!isFinitePoint(point) || !Number.isInteger(edge)) {
    return null;
  }
  if (edge < 0 || edge >= points.length) {
    return null;
  }
  return regionFromShape([
    ...points.slice(0, edge + 1),
    asPoint(point),
    ...points.slice(edge + 1),
  ]);
}

/** Moves point `index` to `point` (clamped into the photo). `null` when a rule breaks. */
export function moveShapePoint(
  region: Region,
  index: number,
  point: Point,
): Region | null {
  const points = shapeOf(region);
  if (!isFinitePoint(point) || !Number.isInteger(index)) {
    return null;
  }
  if (index < 0 || index >= points.length) {
    return null;
  }
  return regionFromShape(
    points.map((existing, i) => (i === index ? asPoint(point) : existing)),
  );
}

/** Removes point `index`. `null` when fewer than 3 points would be left or a rule breaks. */
export function removeShapePoint(region: Region, index: number): Region | null {
  const points = shapeOf(region);
  if (!Number.isInteger(index) || index < 0 || index >= points.length) {
    return null;
  }
  return regionFromShape(points.filter((_, i) => i !== index));
}
