import type { Project } from "./schemas.ts";
import { renderKind } from "./setup-render.ts";

/**
 * The furthest step the project allows: 1 until it has a photo, a frame and a cleared photo,
 * 2 from then on, 3 once there is something to render (`renderKind`): a product is placed, or
 * a fixture was added.
 */
export function maxReachableStep(project: Project): 1 | 2 | 3 {
  if (
    project.photoUrl === null ||
    project.region === null ||
    project.clearedPhotoUrl === null
  ) {
    return 1;
  }
  return renderKind(project) === null ? 2 : 3;
}
