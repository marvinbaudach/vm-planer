/** A corner on the pixel grid of a mask, or a point in fractions of the frame. */
type Point = readonly [number, number];

/** One part or hole of a traced mask: its pixel count and the corners of its border. */
type Part = {
  readonly pixels: number;
  readonly ring: readonly Point[];
};

/** Most rings (outer borders and holes) one object may carry. */
export const MAX_RINGS = 8;
/** Fewest and most points of one ring. */
export const MIN_RING_POINTS = 3;
export const MAX_RING_POINTS = 200;
/** A part or hole with fewer pixels than this share of the largest part is dropped. */
export const MIN_PART_SHARE = 0.01;
/** How far a simplified ring may stray from the traced one, in mask pixels. */
export const SIMPLIFY_TOLERANCE_PX = 1;
const COORDINATE_DECIMALS = 4;
const ROUNDING = 10 ** COORDINATE_DECIMALS;
/** A ring above `MAX_RING_POINTS` is simplified again with the tolerance multiplied by this. */
const TOLERANCE_GROWTH = 2;

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.min(
    1,
    Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared),
  );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Douglas-Peucker on a closed ring (the first point is not repeated at the
 * end). The ring is split at its first point and the point farthest from it,
 * and both halves are simplified; no point of the result is farther than
 * `tolerance` from the original outline. Rings of three points or fewer stay.
 */
export function simplifyRing(
  ring: readonly Point[],
  tolerance: number,
): Point[] {
  const count = ring.length;
  if (count <= MIN_RING_POINTS) return [...ring];
  const first = ring[0] as Point;
  let anchor = 1;
  let anchorDistance = -1;
  ring.forEach((point, index) => {
    const distance = Math.hypot(point[0] - first[0], point[1] - first[1]);
    if (distance > anchorDistance) {
      anchor = index;
      anchorDistance = distance;
    }
  });
  const keep = new Uint8Array(count);
  keep[0] = 1;
  keep[anchor] = 1;
  const at = (index: number): Point => ring[index % count] as Point;
  const pending: [number, number][] = [
    [0, anchor],
    [anchor, count],
  ];
  for (let span = pending.pop(); span !== undefined; span = pending.pop()) {
    const [from, to] = span;
    let worst = -1;
    let worstDistance = tolerance;
    for (let index = from + 1; index < to; index += 1) {
      const distance = distanceToSegment(at(index), at(from), at(to));
      if (distance > worstDistance) {
        worst = index;
        worstDistance = distance;
      }
    }
    if (worst < 0) continue;
    keep[worst % count] = 1;
    pending.push([from, worst], [worst, to]);
  }
  return ring.filter((_, index) => keep[index] === 1);
}

/**
 * `simplifyRing`, and when more than `maxPoints` remain, again from the
 * original ring with the tolerance doubled until the ring fits.
 */
export function simplifyWithin(
  ring: readonly Point[],
  tolerance: number,
  maxPoints: number,
): Point[] {
  let current = tolerance;
  let result = simplifyRing(ring, current);
  while (result.length > maxPoints) {
    current *= TOLERANCE_GROWTH;
    result = simplifyRing(ring, current);
  }
  return result;
}

const round = (value: number): number =>
  Math.round(value * ROUNDING) / ROUNDING;
const clampUnit = (value: number): number => Math.min(Math.max(value, 0), 1);

/** Rounding may make neighbours equal; the ring is closed, so the last point meets the first. */
function withoutRepeats(ring: readonly Point[]): Point[] {
  const kept = ring.filter((point, index) => {
    const before = ring[(index + ring.length - 1) % ring.length] as Point;
    return point[0] !== before[0] || point[1] !== before[1];
  });
  return kept;
}

/** Area inside a closed ring (shoelace formula). */
function ringArea(ring: readonly Point[]): number {
  const twice = ring.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = ring[(index + 1) % ring.length] as Point;
    return sum + x * nextY - nextX * y;
  }, 0);
  return Math.abs(twice) / 2;
}

/**
 * The rings of an outline from the traced parts and holes of a `width` x
 * `height` mask: parts and holes under `MIN_PART_SHARE` of the largest part are
 * dropped, the rest simplified to `SIMPLIFY_TOLERANCE_PX`, held to
 * `MAX_RING_POINTS`, turned into fractions of the mask (0..1, four decimals),
 * and rings of fewer than `MIN_RING_POINTS` points dropped. The largest part
 * comes first; at most `MAX_RINGS` remain, the others in order of enclosed
 * area; none means no outline. A hole is a ring like any other.
 */
export function shapeRings(
  parts: readonly Part[],
  width: number,
  height: number,
  holes: readonly Part[] = [],
): [number, number][][] {
  const largest = Math.max(0, ...parts.map((part) => part.pixels));
  const big = (part: Part): boolean => part.pixels >= largest * MIN_PART_SHARE;
  const [first, ...others] = [...parts]
    .filter(big)
    .sort((a, b) => b.pixels - a.pixels);
  const rest = [...others, ...holes.filter(big)]
    .map((part) => ({ part, area: ringArea(part.ring) }))
    .sort((a, b) => b.area - a.area)
    .map(({ part }) => part);
  return (first === undefined ? [] : [first, ...rest])
    .map((part) =>
      withoutRepeats(
        simplifyWithin(part.ring, SIMPLIFY_TOLERANCE_PX, MAX_RING_POINTS).map(
          ([x, y]): Point => [
            round(clampUnit(x / width)),
            round(clampUnit(y / height)),
          ],
        ),
      ).map(([x, y]): [number, number] => [x, y]),
    )
    .filter((ring) => ring.length >= MIN_RING_POINTS)
    .slice(0, MAX_RINGS);
}
