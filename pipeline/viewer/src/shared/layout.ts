import type { Scene } from "../../../src/schemas/scene.ts";

/** Hook-point position of a garment hanging in its slot on the rail. */
export function garmentPosition(
  scene: Scene,
  x: number,
): [number, number, number] {
  return [x, scene.rail.heightM - scene.rail.hookRiseM, scene.rail.z];
}
