import {
  fixtureFootprint,
  type Fixture,
  type StoreFormat,
} from "@vm-planner/core";
import { degToRad } from "../units.ts";
import { signPlacement } from "../room/sign-placement.ts";

/** A point on the floor plan: x, z in metres. */
export type PlanPoint = readonly [number, number];

/** Picture margin kept free at each side when the camera is moved to make things fit. */
const EDGE_MARGIN_DEG = 1.5;
/** How close the camera may come to a fixture that is not part of the view, in metres. */
const CAMERA_CLEARANCE_M = 0.4;
/** How far along the near edge the search looks, and its step, in metres. */
const SLIDE_RANGE_M = 6;
const SLIDE_STEP_M = 0.05;
/** The zone's "tall" things; a table is low enough to look over. */
const SIGHT_BLOCKING_TYPES: readonly Fixture["type"][] = ["mannequin", "rail"];

/** The four floor corners of every fixture, in metres. */
export function footprintCorners(fixtures: readonly Fixture[]): PlanPoint[] {
  return fixtures.flatMap((fixture): PlanPoint[] => {
    const r = fixtureFootprint(fixture);
    return [
      [r.minX / 100, r.minZ / 100],
      [r.minX / 100, r.maxZ / 100],
      [r.maxX / 100, r.minZ / 100],
      [r.maxX / 100, r.maxZ / 100],
    ];
  });
}

/**
 * The two ends of the wall sign, when the zone is the back wall that carries
 * it: the sign is part of what that view has to show. Empty otherwise.
 */
export function wallSignEnds(format: StoreFormat, zone: string): PlanPoint[] {
  if (zone !== "wall-back") return [];
  const sign = signPlacement(format);
  if (!sign) return [];
  const [x, , z] = sign.position;
  return [
    [x - sign.widthM / 2, z],
    [x + sign.widthM / 2, z],
  ];
}

/** The angle of `point` seen from `from`, counted from the unit vector `forward`; positive to the camera's right (Y up). */
function bearing(
  from: PlanPoint,
  forward: PlanPoint,
  point: PlanPoint,
): number {
  const dx = point[0] - from[0];
  const dz = point[1] - from[1];
  const along = dx * forward[0] + dz * forward[1];
  // The camera's right-hand side, looking along `forward` with Y up.
  const right = dx * -forward[1] + dz * forward[0];
  return Math.atan2(right, along);
}

type Span = { min: number; max: number };

function spanOf(angles: readonly number[]): Span {
  return { min: Math.min(...angles), max: Math.max(...angles) };
}

/** What the camera looks like from one candidate spot: the facing that centres the points, and how wide they are. */
type View = {
  position: PlanPoint;
  /** Unit vector the camera faces. */
  facing: PlanPoint;
  /** Angular width of the points, radians. */
  width: number;
};

function viewFrom(
  position: PlanPoint,
  forward: PlanPoint,
  points: readonly PlanPoint[],
): View {
  const span = spanOf(points.map((point) => bearing(position, forward, point)));
  const mid = (span.min + span.max) / 2;
  // Turn `forward` by `mid` towards the right.
  const facing: PlanPoint = [
    forward[0] * Math.cos(mid) - forward[1] * Math.sin(mid),
    forward[1] * Math.cos(mid) + forward[0] * Math.sin(mid),
  ];
  return { position, facing, width: span.max - span.min };
}

/**
 * Whether a fixture that is not part of the zone is in the way: the camera
 * stands against it, or its floor rectangle, seen from the camera, overlaps
 * the view's angle and its nearest corner is closer than the nearest thing
 * the view is about. The camera keeps `CAMERA_CLEARANCE_M` from every rectangle.
 */
function blocksView(
  view: View,
  halfFov: number,
  nearestShown: number,
  blockers: readonly Fixture[],
): boolean {
  return blockers.some((fixture) => {
    const r = fixtureFootprint(fixture);
    const clearance = CAMERA_CLEARANCE_M * 100;
    const [x, z] = view.position;
    if (
      x * 100 > r.minX - clearance &&
      x * 100 < r.maxX + clearance &&
      z * 100 > r.minZ - clearance &&
      z * 100 < r.maxZ + clearance
    ) {
      return true;
    }
    const corners = footprintCorners([fixture]);
    const span = spanOf(
      corners.map((c) => bearing(view.position, view.facing, c)),
    );
    // A rectangle that wraps round the back of the camera is not in front of it.
    if (span.max - span.min > Math.PI) return false;
    const nearest = Math.min(
      ...corners.map((c) => Math.hypot(c[0] - x, c[1] - z)),
    );
    return span.max > -halfFov && span.min < halfFov && nearest < nearestShown;
  });
}

export type ObliqueInput = {
  /** The fixtures of the zone and, for the back wall, the ends of its sign. */
  points: readonly PlanPoint[];
  /** Where the frontal pose would stand after the room clamp. */
  frontalPosition: PlanPoint;
  /** Unit vector from the camera towards the zone. */
  forward: PlanPoint;
  /** Unit vector along which the camera may slide. */
  slide: PlanPoint;
  /** Maps a candidate to a spot inside the room. */
  clampToRoom: (position: PlanPoint) => PlanPoint;
  /** Horizontal field of view, radians. */
  horizontalFovRad: number;
  /** The fixtures of the zone are not blockers; every other one may be. */
  blockers: readonly Fixture[];
};

/**
 * A camera spot and facing that fit `points` into the picture when the room
 * is too shallow to stand back for it: slide the camera along the wall it is
 * pressed against, nearest to the frontal spot first, and take the first
 * where everything is in with a small margin and no other fixture stands in
 * view. When nothing fits, the spot where the points subtend the narrowest
 * angle. Undefined when every candidate is blocked.
 */
export function obliqueView(input: ObliqueInput): View | undefined {
  const { points, forward, slide, horizontalFovRad } = input;
  const fits = horizontalFovRad - 2 * degToRad(EDGE_MARGIN_DEG);
  const steps = Math.round(SLIDE_RANGE_M / SLIDE_STEP_M);
  const offsets = Array.from({ length: 2 * steps + 1 }, (_, i) => i - steps)
    .map((i) => i * SLIDE_STEP_M)
    .sort((a, b) => Math.abs(a) - Math.abs(b));
  let best: View | undefined;
  const seen = new Set<string>();
  for (const offset of offsets) {
    const spot = input.clampToRoom([
      input.frontalPosition[0] + slide[0] * offset,
      input.frontalPosition[1] + slide[1] * offset,
    ]);
    const key = `${spot[0].toFixed(3)},${spot[1].toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const view = viewFrom(spot, forward, points);
    const nearestShown = Math.min(
      ...points.map((p) => Math.hypot(p[0] - spot[0], p[1] - spot[1])),
    );
    if (blocksView(view, horizontalFovRad / 2, nearestShown, input.blockers))
      continue;
    if (view.width <= fits) return view;
    if (!best || view.width < best.width) best = view;
  }
  return best;
}

/** The fixtures of `format` outside `zone` that are tall enough to stand in a view. */
export function sightBlockers(format: StoreFormat, zone: string): Fixture[] {
  return format.fixtures.filter(
    (fixture) =>
      fixture.zone !== zone && SIGHT_BLOCKING_TYPES.includes(fixture.type),
  );
}
