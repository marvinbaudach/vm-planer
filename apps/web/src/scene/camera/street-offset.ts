import type { StoreFormat } from "@vm-planner/core";
import { frameBars } from "../room/frames.ts";
import { openingPlacements, type OpeningPlacement } from "../wall-geometry.ts";

type Point = readonly [number, number];

/** The sideways search: how far from the fixture's axis, and in what steps, in metres. */
const MAX_OFFSET_M = 3;
const OFFSET_STEP_M = 0.02;
/** Nothing hidden: below this share the subject counts as clear. */
const CLEAR_SHARE = 0.002;
/** A gain smaller than this is not worth a sideways step: a bar over this little of the subject's width stays. */
const WORTH_SHARE = 0.02;
/** A frame bar this thin and tall is a post or a mullion; heads and transoms are not. */
const THIN_BAR_M = 0.1;
const TALL_BAR_M = 1;

type WindowGeometry = {
  opening: OpeningPlacement;
  /** Unit vectors in the plan: along the wall, and into the room. */
  along: Point;
  inward: Point;
  /** The posts and mullions of the real frame, in the window's own frame: middle and width along the wall, depth into the room. */
  bars: { centre: number; width: number; depth: number }[];
};

const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];

/** The window of the format whose width the point stands behind, with the bars of its real frame. */
function windowBehind(
  format: StoreFormat,
  point: Point,
): WindowGeometry | undefined {
  for (const opening of openingPlacements(format)) {
    if (opening.kind !== "window") continue;
    // The opening's local X and Z in the plan.
    const along: Point = [
      Math.cos(opening.rotationY),
      -Math.sin(opening.rotationY),
    ];
    const inward: Point = [
      Math.sin(opening.rotationY),
      Math.cos(opening.rotationY),
    ];
    const from: Point = [
      point[0] - opening.position[0],
      point[1] - opening.position[2],
    ];
    if (Math.abs(dot(from, along)) > opening.width / 2) continue;
    if (dot(from, inward) <= 0) continue;
    const bars = frameBars("window", opening.width, opening.height)
      .filter((bar) => bar.size[0] <= THIN_BAR_M && bar.size[1] >= TALL_BAR_M)
      .map((bar) => ({
        centre: bar.center[0],
        width: bar.size[0],
        depth: bar.size[2],
      }));
    return { opening, along, inward, bars };
  }
  return undefined;
}

/**
 * Where a point of the plan, seen from `out` (both relative to the window's
 * middle), lies in the plane of the wall, along the wall.
 */
function inWallPlane(
  window: WindowGeometry,
  out: Point,
  point: Point,
): number | undefined {
  const distance = dot(point, window.inward) - dot(out, window.inward);
  if (distance <= 0) return undefined;
  const t = -dot(out, window.inward) / distance;
  return (
    dot(out, window.along) +
    t * (dot(point, window.along) - dot(out, window.along))
  );
}

/**
 * The share of the subject's width that the frame hides, seen from `camera`.
 * The subject's corners are carried through the plane of the wall; so are the
 * corners of every post and mullion, whose depth shows as extra width in an
 * oblique view; the wall beyond the posts hides what lies behind it. A
 * point's place in the plane does not depend on its height, so the floor
 * plan is enough. Undefined when the camera is not outside the window.
 */
function hiddenShare(
  window: WindowGeometry,
  corners: readonly Point[],
  camera: Point,
): number | undefined {
  const origin: Point = [
    window.opening.position[0],
    window.opening.position[2],
  ];
  const out: Point = [camera[0] - origin[0], camera[1] - origin[1]];
  const place = (a: number, n: number): number | undefined =>
    inWallPlane(window, out, [
      window.along[0] * a + window.inward[0] * n,
      window.along[1] * a + window.inward[1] * n,
    ]);
  const lateral = corners.flatMap((corner) => {
    const at = inWallPlane(window, out, [
      corner[0] - origin[0],
      corner[1] - origin[1],
    ]);
    return at === undefined ? [] : [at];
  });
  if (lateral.length === 0) return undefined;
  const min = Math.min(...lateral);
  const max = Math.max(...lateral);
  if (max - min <= 0) return 0;
  const half = window.opening.width / 2;
  const blockers = [
    { from: -Infinity, to: -half },
    { from: half, to: Infinity },
    ...window.bars.flatMap((bar) => {
      const seen = [-1, 1].flatMap((sa) =>
        [-1, 1].flatMap((sn) => {
          const at = place(
            bar.centre + (sa * bar.width) / 2,
            (sn * bar.depth) / 2,
          );
          return at === undefined ? [] : [at];
        }),
      );
      return seen.length === 0
        ? []
        : [{ from: Math.min(...seen), to: Math.max(...seen) }];
    }),
  ];
  // Overlapping blockers (a post and the wall beside it) hide the same stretch once.
  const clipped = blockers
    .map((o) => ({ from: Math.max(min, o.from), to: Math.min(max, o.to) }))
    .filter((o) => o.to > o.from)
    .sort((a, b) => a.from - b.from);
  let hidden = 0;
  let reached = -Infinity;
  for (const o of clipped) {
    hidden += Math.max(0, o.to - Math.max(o.from, reached));
    reached = Math.max(reached, o.to);
  }
  return hidden / (max - min);
}

/**
 * How far the street camera should stand to the side of the subject's axis
 * (along the unit vector `side`) so that the frame of the window it stands in
 * hides as little of it as possible. `corners` is the subject's floor
 * rectangle and `camera` the spot on the axis. The smallest shift that hides
 * nothing wins; when none does, the smallest shift within `WORTH_SHARE` of the
 * least hidden share found within `MAX_OFFSET_M`, so a clear axis stays put
 * and a bar over a sliver is not worth an oblique view. Zero when the subject
 * stands behind no window.
 */
export function streetOffsetM(
  format: StoreFormat,
  corners: readonly Point[],
  camera: Point,
  side: Point,
): number {
  const centre: Point = [
    corners.reduce((sum, c) => sum + c[0], 0) / corners.length,
    corners.reduce((sum, c) => sum + c[1], 0) / corners.length,
  ];
  const window = windowBehind(format, centre);
  if (!window) return 0;
  const steps = Math.round(MAX_OFFSET_M / OFFSET_STEP_M);
  const scored = Array.from(
    { length: 2 * steps + 1 },
    (_, i) => (i - steps) * OFFSET_STEP_M,
  )
    .flatMap((offset) => {
      const share = hiddenShare(window, corners, [
        camera[0] + side[0] * offset,
        camera[1] + side[1] * offset,
      ]);
      return share === undefined ? [] : [{ offset, share }];
    })
    .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset));
  const least = Math.min(...scored.map((c) => c.share));
  // A pose that hides nothing wins; otherwise the least oblique one within
  // `WORTH_SHARE` of the best.
  const allowed = least <= CLEAR_SHARE ? CLEAR_SHARE : least + WORTH_SHARE;
  return scored.find((c) => c.share <= allowed)?.offset ?? 0;
}
