import {
  BoxGeometry,
  CylinderGeometry,
  MeshStandardMaterial,
  TorusGeometry,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { cmToM } from "../units.ts";
import { RAIL_BAR_RADIUS_CM } from "../fixtures/dimensions.ts";
import { SHOULDER_DROP_M } from "./templates.ts";

/**
 * A slim black hanger, in metres, origin at the bar's centre line. The garment
 * hangs with its shoulder line `SHOULDER_DROP_M` below the origin. The hanger
 * lies in the garment's own frame: shoulders along x, the bar along z.
 */

export const HANGER_WIDTH_M = 0.42;
const WIRE_RADIUS_M = 0.0025;
/** Air between the bar and the hook, so the two never touch. */
const HOOK_CLEARANCE_M = 0.003;
/** The hook is an arc over the bar, a little more than a half turn. */
const HOOK_ARC = Math.PI * 1.2;
const HOOK_RADIAL_SEGMENTS = 6;
const HOOK_TUBULAR_SEGMENTS = 16;
const WIRE_SEGMENTS = 6;

/** The shoulder arms slope down from the neck to the tips. */
const APEX_DROP_M = SHOULDER_DROP_M - 0.012;
const TIP_DROP_M = SHOULDER_DROP_M + 0.02;
const ARM_THICKNESS_M = 0.01;
const ARM_DEPTH_M = 0.012;

/** Radius of the hook's arc, around the bar. */
export const HOOK_RADIUS_M =
  cmToM(RAIL_BAR_RADIUS_CM) + HOOK_CLEARANCE_M + WIRE_RADIUS_M;

function shoulderArm(side: 1 | -1): BufferGeometry {
  const halfWidth = HANGER_WIDTH_M / 2;
  const rise = TIP_DROP_M - APEX_DROP_M;
  const length = Math.hypot(halfWidth, rise);
  const arm = new BoxGeometry(length, ARM_THICKNESS_M, ARM_DEPTH_M);
  // The arm's centre lies halfway from the apex to the tip.
  arm.rotateZ(-side * Math.atan2(rise, halfWidth));
  arm.translate((side * halfWidth) / 2, -(APEX_DROP_M + TIP_DROP_M) / 2, 0);
  return arm;
}

function buildHanger(): BufferGeometry {
  const hook = new TorusGeometry(
    HOOK_RADIUS_M,
    WIRE_RADIUS_M,
    HOOK_RADIAL_SEGMENTS,
    HOOK_TUBULAR_SEGMENTS,
    HOOK_ARC,
  );
  // The neck runs from the foot of the arc down to the apex of the shoulders.
  const neckLength = APEX_DROP_M;
  const neck = new CylinderGeometry(
    WIRE_RADIUS_M,
    WIRE_RADIUS_M,
    neckLength,
    WIRE_SEGMENTS,
  );
  neck.translate(HOOK_RADIUS_M, -neckLength / 2, 0);
  const parts = [hook, neck, shoulderArm(1), shoulderArm(-1)];
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** One hanger for every hanging garment; shared like the templates. */
export const HANGER_GEOMETRY: BufferGeometry = buildHanger();

/** Black lacquered wood or metal; dark, but not a hole in the picture. */
export const HANGER_MATERIAL = new MeshStandardMaterial({
  color: "#1b1b1d",
  metalness: 0.3,
  roughness: 0.45,
});
