import type { RenderCheck } from "./render-check.ts";
import type { Project, RenderVersion } from "./schemas.ts";
import {
  collectionById,
  collectionOf,
  type Collection,
} from "./collections/index.ts";
import type { VersionSign } from "./sign.ts";

/** A project keeps this many render versions, the newest first. */
export const MAX_VERSIONS = 5;

/**
 * Puts the version first and keeps the newest `MAX_VERSIONS`. `dropped` are the versions that
 * fell off the end, so the caller can remove their images.
 */
export function addVersion(
  project: Project,
  version: RenderVersion,
): { readonly project: Project; readonly dropped: readonly RenderVersion[] } {
  const all = [
    version,
    ...project.versions.filter((other) => other.id !== version.id),
  ];
  return {
    project: { ...project, versions: all.slice(0, MAX_VERSIONS) },
    dropped: all.slice(MAX_VERSIONS),
  };
}

/** The project with the promo clip's key on this version; an unknown id returns the input. */
export function setVersionVideo(
  project: Project,
  versionId: string,
  key: string,
): Project {
  return project.versions.some((version) => version.id === versionId)
    ? {
        ...project,
        versions: project.versions.map((version) =>
          version.id === versionId ? { ...version, videoUrl: key } : version,
        ),
      }
    : project;
}

/** The project with the render check on this version; an unknown id returns the input. */
export function setVersionCheck(
  project: Project,
  versionId: string,
  check: RenderCheck,
): Project {
  return project.versions.some((version) => version.id === versionId)
    ? {
        ...project,
        versions: project.versions.map((version) =>
          version.id === versionId ? { ...version, check } : version,
        ),
      }
    : project;
}

/** Every image-store key a version holds: its image and, if one was made, its clip. */
export function versionKeys(version: RenderVersion): string[] {
  return [
    version.imageUrl,
    ...(version.plainUrl === undefined ? [] : [version.plainUrl]),
    ...(version.videoUrl === undefined ? [] : [version.videoUrl]),
  ];
}

export const plainImageKey = (version: RenderVersion): string =>
  version.plainUrl ?? version.imageUrl;

export function versionSignOf(project: Project): VersionSign | undefined {
  const sign = project.sign;
  return sign?.shown
    ? {
        collectionId: collectionOf(project).id,
        x: sign.x,
        y: sign.y,
        size: sign.size,
      }
    : undefined;
}

/**
 * The brand a version was rendered for: the one its snapshot keeps, else the one of its wordmark,
 * else (a version stored before either was kept) the project's current one.
 */
export function versionCollectionOf(
  snapshot:
    Pick<RenderVersion["snapshot"], "collectionId" | "sign"> | undefined,
  project: Pick<Project, "collectionId">,
): Collection {
  const id = snapshot?.collectionId ?? snapshot?.sign?.collectionId;
  return id === undefined ? collectionOf(project) : collectionById(id);
}

/** The project without the version that holds this image key; an unknown key returns the input. */
export function removeVersionImage(
  project: Project,
  imageUrl: string,
): Project {
  return project.versions.some((version) => version.imageUrl === imageUrl)
    ? {
        ...project,
        versions: project.versions.filter(
          (version) => version.imageUrl !== imageUrl,
        ),
      }
    : project;
}

/** The version with this id, else the newest, else `null` when there is none. */
export function shownVersion(
  versions: readonly RenderVersion[],
  id: string | null,
): RenderVersion | null {
  return versions.find((version) => version.id === id) ?? versions[0] ?? null;
}
