import { PerspectiveCamera, Vector3 } from "three";
import type { CameraPose, Viewport } from "../../src/scene/camera/presets.ts";
import { NEAR_M, FAR_M } from "../../src/scene/camera/presets.ts";

/**
 * Where a world point lands in the picture of a pose, in normalised device
 * coordinates (-1 to 1 is inside the picture). Built on three's own camera, so
 * it does not share the pose code's maths.
 */
export function project(
  pose: CameraPose,
  viewport: Viewport,
  point: readonly [number, number, number],
): { x: number; y: number; depth: number } {
  const camera = new PerspectiveCamera(
    viewport.fovDeg,
    viewport.aspect,
    NEAR_M,
    FAR_M,
  );
  camera.position.set(...pose.position);
  camera.lookAt(new Vector3(...pose.target));
  camera.updateMatrixWorld();
  const local = new Vector3(...point).applyMatrix4(camera.matrixWorldInverse);
  const ndc = new Vector3(...point).project(camera);
  return { x: ndc.x, y: ndc.y, depth: -local.z };
}
