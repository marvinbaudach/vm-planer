import { MeshStandardMaterial } from "three";
import {
  BLACK_METAL_COLOR,
  CEILING_COLOR,
  CEILING_ROUGHNESS,
  SPOT_LENS_EMISSIVE,
  SPOT_LENS_EMISSIVE_INTENSITY,
  WALL_COLOR,
  WALL_ROUGHNESS,
} from "./constants.ts";

/**
 * Shared by every room, so a format switch neither rebuilds nor leaks them. They are passed
 * as `material` props, never as declarative children, so r3f does not dispose them on unmount.
 */
export const ROOM_MATERIALS = {
  wall: new MeshStandardMaterial({
    color: WALL_COLOR,
    roughness: WALL_ROUGHNESS,
  }),
  ceiling: new MeshStandardMaterial({
    color: CEILING_COLOR,
    roughness: CEILING_ROUGHNESS,
  }),
  metal: new MeshStandardMaterial({
    color: BLACK_METAL_COLOR,
    metalness: 0.5,
    roughness: 0.45,
  }),
  /** The lens of a spot: a small bright emissive disc. */
  lens: new MeshStandardMaterial({
    color: "#f4f1ea",
    emissive: SPOT_LENS_EMISSIVE,
    emissiveIntensity: SPOT_LENS_EMISSIVE_INTENSITY,
    roughness: 0.4,
  }),
} as const;
