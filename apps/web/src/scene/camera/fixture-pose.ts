import {
  deriveSlots,
  fixtureFootprint,
  fixtureSize,
  rotateY,
  type Fixture,
  type StoreFormat,
} from "@vm-planner/core";
import { cmToM, degToRad, type Tuple3 } from "../units.ts";
import { streetOffsetM } from "./street-offset.ts";
import type { CameraPose, Viewport } from "./presets.ts";

/** A standing visitor's eye. */
export const EYE_HEIGHT_M = 1.55;
/** How far from the fixture's front face the detail camera stands: it fits width and height, within these. */
export const MIN_STANDOFF_M = 1.4;
export const MAX_STANDOFF_M = 3;
/** Fit margin around the fixture's width and height. */
const FIT_MARGIN = 1.3;
/** A piece reaches this far above and below its slot's reference height (its visual centre). */
export const ITEM_HALF_HEIGHT_M = 0.45;
/** Keeps interior cameras off the walls. */
const WALL_MARGIN_M = 0.4;
/** The window is looked at from the street, like a passer-by does. */
const EXTERIOR_ZONE = "window";
/** A dressed mannequin is wider than its 50 cm footprint (the coat), by this much on each side. */
export const MANNEQUIN_OVERHANG_M = 0.07;
/** The depth of a dressed mannequin's body, front to back. */
export const MANNEQUIN_BODY_DEPTH_M = 0.3;
/** Where the camera looks when a fixture has no slots (none of the bundled ones). */
const FALLBACK_TARGET_HEIGHT_M = 1.2;

/** Half the tangent of the vertical field of view. */
function halfVerticalTan(viewport: Viewport): number {
  return Math.tan(degToRad(viewport.fovDeg) / 2);
}

/** Half the tangent of the horizontal field of view. */
function halfHorizontalTan(viewport: Viewport): number {
  return halfVerticalTan(viewport) * viewport.aspect;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** What the detail camera looks at and must fit: the slots' mean reference height and their vertical extent. */
type SlotHeights = {
  meanM: number;
  bottomM: number;
  topM: number;
};

/**
 * The heights of the fixture's slots in metres. Each piece spans its
 * reference height plus and minus `ITEM_HALF_HEIGHT_M`; a mannequin stands
 * on the floor, so its extent starts there.
 */
function slotHeights(format: StoreFormat, fixture: Fixture): SlotHeights {
  const slots = deriveSlots(format).filter(
    (slot) => slot.fixtureId === fixture.id,
  );
  if (slots.length === 0) {
    return {
      meanM: FALLBACK_TARGET_HEIGHT_M,
      bottomM: FALLBACK_TARGET_HEIGHT_M,
      topM: FALLBACK_TARGET_HEIGHT_M,
    };
  }
  const heights = slots.map((slot) => cmToM(slot.referenceHeightCm));
  const bottoms = slots.map((slot) =>
    slot.kind === "mannequin"
      ? 0
      : cmToM(slot.referenceHeightCm) - ITEM_HALF_HEIGHT_M,
  );
  return {
    meanM: heights.reduce((sum, h) => sum + h, 0) / heights.length,
    bottomM: Math.min(...bottoms),
    topM: Math.max(...heights) + ITEM_HALF_HEIGHT_M,
  };
}

/**
 * The floor rectangle the street camera has to see through the window. A
 * table or plinth is its footprint. A dressed mannequin is a slab: the
 * footprint's width plus `MANNEQUIN_OVERHANG_M` on each side for the coat, but
 * only `MANNEQUIN_BODY_DEPTH_M` deep, about the middle of the footprint (the
 * 50 cm footprint is the base and the room around the figure, not its body).
 * Metres, as (x, z).
 */
function subjectCorners(fixture: Fixture): [number, number][] {
  const r = fixtureFootprint(fixture);
  const dressed = fixture.type === "mannequin";
  const grow = dressed ? MANNEQUIN_OVERHANG_M : 0;
  const [x0, x1] = [cmToM(r.minX) - grow, cmToM(r.maxX) + grow];
  const middle = cmToM(r.minZ + r.maxZ) / 2;
  const half = dressed
    ? MANNEQUIN_BODY_DEPTH_M / 2
    : cmToM(r.maxZ - r.minZ) / 2;
  const [z0, z1] = [middle - half, middle + half];
  return [
    [x0, z0],
    [x0, z1],
    [x1, z0],
    [x1, z1],
  ];
}

/**
 * How far a ray from `origin` (x, z) along the horizontal `direction` may run
 * before it leaves the box centred on the room's middle with the given `half`
 * sizes (x, z); never negative.
 */
function runInsideBox(
  origin: readonly [number, number],
  direction: readonly [number, number],
  half: readonly [number, number],
): number {
  const limits = [0, 1].map((axis) => {
    const d = direction[axis] ?? 0;
    const o = origin[axis] ?? 0;
    const h = half[axis] ?? 0;
    if (d === 0) return Infinity;
    return ((d > 0 ? h : -h) - o) / d;
  });
  return Math.max(0, Math.min(...limits));
}

/**
 * The detail pose of one fixture: the camera at eye height, in front of the
 * fixture along its front direction, looking at its centre at the mean
 * reference height of its slots. It stands `MIN_STANDOFF_M` to
 * `MAX_STANDOFF_M` from the fixture's front face, far enough to fit its width
 * and the height of its pieces (above and below the line of sight) with a
 * margin. Interior cameras slide back along that line to stay inside
 * the room's walls; a window fixture is viewed from the street, unclamped,
 * and from beside that line when a mullion of its window would stand in front
 * of it (the target stays on the fixture).
 * Null for an unknown fixture id.
 */
export function fixturePose(
  format: StoreFormat,
  fixtureId: string,
  viewport: Viewport,
): CameraPose | null {
  const fixture = format.fixtures.find((f) => f.id === fixtureId);
  if (!fixture) return null;

  const { widthCm, depthCm } = fixtureSize(fixture);
  const front = rotateY(0, 1, fixture.rotationY);
  const centre: readonly [number, number] = [
    cmToM(fixture.position.x),
    cmToM(fixture.position.z),
  ];
  const heights = slotHeights(format, fixture);
  const fittedToWidth =
    ((cmToM(widthCm) / 2) * FIT_MARGIN) / halfHorizontalTan(viewport);
  const halfHeightM = Math.max(
    heights.topM - heights.meanM,
    heights.meanM - heights.bottomM,
  );
  const fittedToHeight = (halfHeightM * FIT_MARGIN) / halfVerticalTan(viewport);
  const standoff = clamp(
    Math.max(fittedToWidth, fittedToHeight),
    MIN_STANDOFF_M,
    MAX_STANDOFF_M,
  );
  const idealRun = cmToM(depthCm) / 2 + standoff;

  const run =
    fixture.zone === EXTERIOR_ZONE
      ? idealRun
      : Math.min(
          idealRun,
          runInsideBox(
            centre,
            [front.x, front.z],
            [
              cmToM(format.room.widthCm) / 2 - WALL_MARGIN_M,
              cmToM(format.room.depthCm) / 2 - WALL_MARGIN_M,
            ],
          ),
        );

  const target: Tuple3 = [centre[0], heights.meanM, centre[1]];
  const onAxis: readonly [number, number] = [
    centre[0] + front.x * run,
    centre[1] + front.z * run,
  ];
  // A mullion between the street and the subject: stand beside the axis instead.
  const shift =
    fixture.zone === EXTERIOR_ZONE
      ? streetOffsetM(format, subjectCorners(fixture), onAxis, [
          front.z,
          -front.x,
        ])
      : 0;
  const position: Tuple3 = [
    onAxis[0] + front.z * shift,
    EYE_HEIGHT_M,
    onAxis[1] - front.x * shift,
  ];
  return { position, target };
}
