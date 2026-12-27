import {
  fixtureFootprint,
  rotateY,
  type Fixture,
  type StoreFormat,
} from "@vm-planner/core";
import { isFixtureView, type CameraPresetId } from "../../state/app-state.ts";
import { cmToM, degToRad, type Tuple3 } from "../units.ts";
import { fixturePose } from "./fixture-pose.ts";
import {
  footprintCorners,
  obliqueView,
  sightBlockers,
  wallSignEnds,
} from "./zone-framing.ts";

export const FIELD_OF_VIEW_DEG = 45;
export const NEAR_M = 0.1;
export const FAR_M = 100;

/** Orbit limits: the camera never sinks below the target height, so never below the floor. */
export const MIN_DISTANCE_M = 0.8;
export const MAX_POLAR_ANGLE = Math.PI / 2 - 0.03;
const MAX_DISTANCE_FACTOR = 2.2;

/** What a zone preset looks at: the eye-level height of the displayed pieces. */
const TARGET_HEIGHT_M = 1.2;
/** The tallest displayed thing a zone preset must fit, a mannequin or a wall unit. */
const ZONE_CONTENT_HEIGHT_M = 2.2;
/** Fit margin around the fixtures. */
const FIT_MARGIN = 1.2;
/** A lone mannequin is 0.5 m wide; frame at least this much. */
const MIN_FIT_WIDTH_M = 1.8;
const ZONE_ELEVATION_DEG = 8;
/** Keeps interior cameras off the walls. */
const WALL_MARGIN_M = 0.4;
/** The window is looked at from the street, so its camera stays outside the room. */
const EXTERIOR_ZONE = "window";
/** A camera this close to its ideal spot counts as standing there. */
const FIT_TOLERANCE_M = 1e-6;
/** Below this length the mean front direction is meaningless (fixtures facing opposite ways). */
const MIN_FRONT_LENGTH = 0.25;

const OVERVIEW_TARGET_HEIGHT_M = 0.8;
const OVERVIEW_ELEVATION_DEG = 35;
const OVERVIEW_MARGIN = 1.3;

export type CameraPose = {
  position: Tuple3;
  target: Tuple3;
};

export type Viewport = {
  /** Vertical field of view in degrees. */
  fovDeg: number;
  /** Width over height of the canvas. */
  aspect: number;
};

function halfTan(angleRad: number): number {
  return Math.tan(angleRad / 2);
}

function horizontalFov(viewport: Viewport): number {
  return 2 * Math.atan(halfTan(degToRad(viewport.fovDeg)) * viewport.aspect);
}

/** The point `distance` from `target` along the horizontal `direction`, lifted by `elevationDeg`. */
function orbitPosition(
  target: Tuple3,
  direction: readonly [number, number],
  distance: number,
  elevationDeg: number,
): Tuple3 {
  const elevation = degToRad(elevationDeg);
  const flat = distance * Math.cos(elevation);
  return [
    target[0] + direction[0] * flat,
    target[1] + distance * Math.sin(elevation),
    target[2] + direction[1] * flat,
  ];
}

/** Overview: the whole room from the street side, high enough to see into it. */
function overviewPose(format: StoreFormat, viewport: Viewport): CameraPose {
  const { widthCm, depthCm, heightCm } = format.room;
  const target: Tuple3 = [0, OVERVIEW_TARGET_HEIGHT_M, 0];
  const elevation = degToRad(OVERVIEW_ELEVATION_DEG);
  const visibleHeight =
    cmToM(depthCm) * Math.sin(elevation) +
    cmToM(heightCm) * Math.cos(elevation);
  const byWidth = cmToM(widthCm) / 2 / halfTan(horizontalFov(viewport));
  const byHeight = visibleHeight / 2 / halfTan(degToRad(viewport.fovDeg));
  const distance = Math.max(byWidth, byHeight) * OVERVIEW_MARGIN;
  return {
    target,
    position: orbitPosition(target, [0, 1], distance, OVERVIEW_ELEVATION_DEG),
  };
}

/** The mean of the fixtures' front directions (local +Z) on the floor plane, normalised. */
function meanFront(fixtures: readonly Fixture[]): readonly [number, number] {
  let x = 0;
  let z = 0;
  for (const fixture of fixtures) {
    const front = rotateY(0, 1, fixture.rotationY);
    x += front.x;
    z += front.z;
  }
  const length = Math.hypot(x, z);
  // Mixed facings (the centre zone): look at them from the entrance.
  return length / fixtures.length < MIN_FRONT_LENGTH
    ? [0, 1]
    : [x / length, z / length];
}

type Box = { minX: number; maxX: number; minZ: number; maxZ: number };

function boundingBox(fixtures: readonly Fixture[]): Box {
  const rects = fixtures.map(fixtureFootprint);
  return {
    minX: Math.min(...rects.map((r) => r.minX)),
    maxX: Math.max(...rects.map((r) => r.maxX)),
    minZ: Math.min(...rects.map((r) => r.minZ)),
    maxZ: Math.max(...rects.map((r) => r.maxZ)),
  };
}

/** The corners of the box, in cm. */
function boxCorners(box: Box): [number, number][] {
  return [
    [box.minX, box.minZ],
    [box.minX, box.maxZ],
    [box.maxX, box.minZ],
    [box.maxX, box.maxZ],
  ];
}

/** Extent of the box along `axis`, in cm. */
function extentAlong(box: Box, axis: readonly [number, number]): number {
  const projected = boxCorners(box).map(([x, z]) => x * axis[0] + z * axis[1]);
  return Math.max(...projected) - Math.min(...projected);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function dot(a: readonly [number, number], b: readonly [number, number]) {
  return a[0] * b[0] + a[1] * b[1];
}

function zonePose(
  format: StoreFormat,
  zone: string,
  viewport: Viewport,
): CameraPose | null {
  const fixtures = format.fixtures.filter((fixture) => fixture.zone === zone);
  if (fixtures.length === 0) return null;
  const box = boundingBox(fixtures);
  const front = meanFront(fixtures);
  const side: readonly [number, number] = [front[1], -front[0]];
  const boxCentre: readonly [number, number] = [
    cmToM((box.minX + box.maxX) / 2),
    cmToM((box.minZ + box.maxZ) / 2),
  ];

  // What the view shows along `side`: the fixtures, and the wall sign of the back wall.
  const signEnds = wallSignEnds(format, zone);
  const sideRange = [
    ...boxCorners(box).map(([x, z]) => cmToM(dot([x, z], side))),
    ...signEnds.map((end) => dot(end, side)),
  ];
  const sideLow = Math.min(...sideRange);
  const sideHigh = Math.max(...sideRange);
  const shift = (sideLow + sideHigh) / 2 - dot(boxCentre, side);
  const target: Tuple3 = [
    boxCentre[0] + side[0] * shift,
    TARGET_HEIGHT_M,
    boxCentre[1] + side[1] * shift,
  ];
  const targetSide = dot([target[0], target[2]], side);
  const halfDepth = cmToM(extentAlong(box, front)) / 2;
  const tanHalfHorizontal = halfTan(horizontalFov(viewport));
  const fitWidth = (half: number, atFront: number): number =>
    (half * FIT_MARGIN) / tanHalfHorizontal + atFront;
  const byWidth = Math.max(
    fitWidth(
      Math.max(
        MIN_FIT_WIDTH_M / 2,
        sideHigh - targetSide,
        targetSide - sideLow,
      ),
      halfDepth,
    ),
    // The sign hangs on the wall, behind the fixtures' front face.
    ...signEnds.map((end) =>
      fitWidth(
        Math.abs(dot(end, side) - targetSide),
        dot([end[0] - target[0], end[1] - target[2]], front),
      ),
    ),
  );
  const byHeight =
    ((ZONE_CONTENT_HEIGHT_M / 2) * FIT_MARGIN) /
      halfTan(degToRad(viewport.fovDeg)) +
    halfDepth;
  const distance = Math.max(byWidth, byHeight);

  const position = orbitPosition(target, front, distance, ZONE_ELEVATION_DEG);
  if (zone === EXTERIOR_ZONE) return { target, position };

  const halfWidth = cmToM(format.room.widthCm) / 2 - WALL_MARGIN_M;
  const halfRoomDepth = cmToM(format.room.depthCm) / 2 - WALL_MARGIN_M;
  const clampToRoom = (spot: readonly [number, number]): [number, number] => [
    clamp(spot[0], -halfWidth, halfWidth),
    clamp(spot[1], -halfRoomDepth, halfRoomDepth),
  ];
  const [x, z] = clampToRoom([position[0], position[2]]);
  const frontal: CameraPose = { target, position: [x, position[1], z] };
  // The room is deep enough to stand back as far as the fit asks: done.
  if (Math.hypot(x - position[0], z - position[2]) < FIT_TOLERANCE_M) {
    return frontal;
  }
  // Only a bay open to the store (the shop-in-shop) is that shallow by nature;
  // the walled rooms keep the frontal view, a little cropped.
  if (signEnds.length === 0 || format.openWalls.length === 0) return frontal;

  // Too shallow: slide along the wall behind the camera to a spot that sees
  // everything at an angle, and aim at the middle of what is to be shown.
  const view = obliqueView({
    points: [...footprintCorners(fixtures), ...signEnds],
    frontalPosition: [x, z],
    forward: [-front[0], -front[1]],
    slide: side,
    clampToRoom,
    horizontalFovRad: horizontalFov(viewport),
    blockers: sightBlockers(format, zone),
  });
  if (!view) return frontal;
  const reach = Math.hypot(x - target[0], z - target[2]);
  return {
    target: [
      view.position[0] + view.facing[0] * reach,
      TARGET_HEIGHT_M,
      view.position[1] + view.facing[1] * reach,
    ],
    position: [view.position[0], position[1], view.position[1]],
  };
}

/**
 * Where the camera stands and looks for a preset. Overview frames the room;
 * a zone preset frames that zone's fixtures from their front side, at eye
 * level; the detail view stands in front of one fixture (`fixturePose`).
 * Zones without fixtures and unknown fixtures fall back to the overview.
 */
export function cameraPose(
  format: StoreFormat,
  preset: CameraPresetId,
  viewport: Viewport,
): CameraPose {
  if (isFixtureView(preset)) {
    return (
      fixturePose(format, preset.fixtureId, viewport) ??
      overviewPose(format, viewport)
    );
  }
  if (preset === "overview") return overviewPose(format, viewport);
  return zonePose(format, preset, viewport) ?? overviewPose(format, viewport);
}

/**
 * How low the user may orbit around the pose's target. The zone and overview
 * poses stay above the target; a detail pose of a tall fixture looks up at it
 * from eye height, so its own pitch is allowed and orbiting never goes lower.
 */
export function maxPolarAngleFor(pose: CameraPose): number {
  const horizontal = Math.hypot(
    pose.position[0] - pose.target[0],
    pose.position[2] - pose.target[2],
  );
  const polar = Math.atan2(horizontal, pose.position[1] - pose.target[1]);
  return Math.max(MAX_POLAR_ANGLE, polar);
}

/** The furthest the user may orbit away, so the overview always fits. */
export function maxDistanceM(format: StoreFormat): number {
  const { widthCm, depthCm, heightCm } = format.room;
  return cmToM(Math.max(widthCm, depthCm, heightCm)) * MAX_DISTANCE_FACTOR;
}
