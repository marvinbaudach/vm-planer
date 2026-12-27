import { versionKeys, type Project } from "@vm-planner/wall";

/**
 * Every image-store key the project holds: its photos, and each version's image and clip. What
 * the startup sweep keeps and what a replaced project removes.
 */
export function projectKeys(project: Project): string[] {
  return [
    project.photoUrl,
    project.clearedPhotoUrl,
    ...project.versions.flatMap(versionKeys),
  ].filter((key) => key !== null);
}
