import { MIN_FIXTURE_WIDTH } from "./fixtures.ts";
import { createProject } from "./project.ts";
import { sameShape } from "./region-shape.ts";
import {
  OutlineSchema,
  RegionSchema,
  type Outline,
  type Project,
  type Region,
} from "./schemas.ts";
import { DepthSchema, type Depth, type FixtureType } from "./vocab.ts";

/** The most entries one detection run may leave in the list. */
export const MAX_DETECTED = 8;

/** A box narrower in height than this (as a fraction of the frame) is no box. */
export const MIN_BOX_HEIGHT = 0.02;

/**
 * What the detection route answers for one entry, before the page gives it an id. `y` and
 * `height` are the optional vertical extent of the box the entry covers in the photo
 * (fractions of the frame's height, `y` from the top, like `x` and `width`); they are only
 * for the overlay of step 1, never for the sketch.
 */
export type DetectedDraft = {
  readonly type: FixtureType;
  readonly x: number;
  readonly width: number;
  readonly y?: number;
  readonly height?: number;
  /** The object's outline in fractions of the frame; without it the box is all there is. */
  readonly outline?: Outline;
  /** Measured by the server: against the wall or in front of it. Absent: the fixture starts on the wall. */
  readonly depth?: Depth;
  /** Reported by the detection: the box shows no merchandise and no decoration. Only `true` is kept. */
  readonly empty?: boolean;
};

/**
 * The vertical extent of a box, cut to the frame (`0..1`), or `undefined` when there is none:
 * a missing or non-finite value, a height that is not above 0, or less than `MIN_BOX_HEIGHT`
 * of the box inside the frame.
 */
export function normalizeBox(
  y: number | undefined,
  height: number | undefined,
): { readonly y: number; readonly height: number } | undefined {
  if (
    y === undefined ||
    height === undefined ||
    !Number.isFinite(y) ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    return undefined;
  }
  if (y >= 0 && y + height <= 1) {
    return height < MIN_BOX_HEIGHT ? undefined : { y, height };
  }
  const top = clamp(y, 0, 1);
  const bottom = clamp(y + height, 0, 1);
  return bottom - top < MIN_BOX_HEIGHT
    ? undefined
    : { y: top, height: bottom - top };
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const withoutDetectedFixtures = (project: Project): Project["fixtures"] =>
  project.fixtures.filter((fixture) => fixture.origin !== "detected");

const sameRegion = (a: Region | null, b: Region): boolean =>
  a !== null &&
  a.x === b.x &&
  a.y === b.y &&
  a.width === b.width &&
  a.height === b.height &&
  sameShape(a, b);

const validOutline = (
  outline: unknown,
): { readonly outline: Outline } | undefined => {
  const parsed = OutlineSchema.safeParse(outline);
  return parsed.success ? { outline: parsed.data } : undefined;
};

const validDepth = (depth: unknown): { readonly depth: Depth } | undefined => {
  const parsed = DepthSchema.safeParse(depth);
  return parsed.success ? { depth: parsed.data } : undefined;
};

/** A fresh project that holds the photo, given as a key of the image store. */
export function startProject(id: string, photoUrl: string): Project {
  return { ...createProject(id), photoUrl };
}

/**
 * Sets the frame and drops everything derived from the old one: the detected list, the cleared
 * photo and the detected-origin fixtures. Added fixtures and the rest stay. A frame that is not
 * valid, or a state that would not change, returns the input.
 */
export function setRegion(project: Project, region: Region): Project {
  if (!RegionSchema.safeParse(region).success) {
    return project;
  }
  const kept = withoutDetectedFixtures(project);
  if (
    sameRegion(project.region, region) &&
    project.detected.length === 0 &&
    project.clearedPhotoUrl === null &&
    kept.length === project.fixtures.length
  ) {
    return project;
  }
  return {
    ...project,
    region,
    detected: [],
    clearedPhotoUrl: null,
    fixtures: kept,
  };
}

/**
 * Makes the entries of a detection safe to store: an entry with a value that is not a number is
 * dropped, `x` is clamped to `[0, 1 - MIN_FIXTURE_WIDTH]` and `width` to
 * `[MIN_FIXTURE_WIDTH, 1 - x]`. A vertical extent is cut to the frame by `normalizeBox` and
 * dropped when it makes no sense; the entry stays. An outline that does not fit `OutlineSchema`
 * is dropped the same way, and so is a depth that is not `wall` or `front`; `empty` stays only
 * when it is exactly `true`. The rest is sorted
 * by `x`, at most eight stay.
 */
export function sanitizeDetected(
  drafts: readonly DetectedDraft[],
): readonly DetectedDraft[] {
  return drafts
    .filter((draft) => Number.isFinite(draft.x) && Number.isFinite(draft.width))
    .map((draft) => {
      const x = clamp(draft.x, 0, 1 - MIN_FIXTURE_WIDTH);
      return {
        type: draft.type,
        x,
        width: clamp(draft.width, MIN_FIXTURE_WIDTH, 1 - x),
        ...normalizeBox(draft.y, draft.height),
        ...validOutline(draft.outline),
        ...validDepth(draft.depth),
        ...(draft.empty === true ? { empty: true } : {}),
      };
    })
    .sort((a, b) => a.x - b.x)
    .slice(0, MAX_DETECTED);
}

/**
 * Stores a detection: the sanitised drafts become the list, each with a fresh id and
 * `keep: true`. Detected-origin fixtures go, as they belonged to the old list.
 */
export function setDetected(
  project: Project,
  drafts: readonly DetectedDraft[],
  newId: () => string,
): Project {
  const entries = sanitizeDetected(drafts).map((draft) => ({
    id: newId(),
    ...draft,
    keep: true,
  }));
  const kept = withoutDetectedFixtures(project);
  if (
    entries.length === 0 &&
    project.detected.length === 0 &&
    kept.length === project.fixtures.length
  ) {
    return project;
  }
  return { ...project, detected: entries, fixtures: kept };
}

/** Stores the cleared photo, a key of the image store. The same key returns the input. */
export function setCleared(project: Project, url: string): Project {
  return project.clearedPhotoUrl === url
    ? project
    : { ...project, clearedPhotoUrl: url };
}

/**
 * "The area is already empty": the photo itself becomes the cleared photo. Needs a photo and a
 * frame; an existing cleared photo is never replaced, so a paid result survives a stray click.
 */
export function confirmRegionEmpty(project: Project): Project {
  if (
    project.photoUrl === null ||
    project.region === null ||
    project.clearedPhotoUrl !== null
  ) {
    return project;
  }
  return { ...project, clearedPhotoUrl: project.photoUrl };
}

/** Discards the cleared photo, which unlocks the frame and the list again. */
export function resetCleared(project: Project): Project {
  return project.clearedPhotoUrl === null
    ? project
    : { ...project, clearedPhotoUrl: null };
}

/** `true` when the user said the area was empty: the cleared photo is the photo itself. */
export function isConfirmedEmpty(project: Project): boolean {
  return (
    project.clearedPhotoUrl !== null &&
    project.clearedPhotoUrl === project.photoUrl
  );
}

/**
 * Sets whether clearing also removes what is not on the list. Locked like the keep choices: once
 * the cleared photo exists the mode is part of its result, so it changes only after a reset.
 */
export function setRemoveUnlisted(project: Project, value: boolean): Project {
  return project.clearedPhotoUrl !== null || project.removeUnlisted === value
    ? project
    : { ...project, removeUnlisted: value };
}

/**
 * Stores the width of the frame in metres. A positive finite number is stored; anything else
 * removes the key.
 */
export function setRegionWidthMeters(
  project: Project,
  meters: number | undefined,
): Project {
  if (meters === undefined || !Number.isFinite(meters) || meters <= 0) {
    if (project.regionWidthMeters === undefined) {
      return project;
    }
    return Object.fromEntries(
      Object.entries(project).filter(([key]) => key !== "regionWidthMeters"),
    ) as Project;
  }
  return project.regionWidthMeters === meters
    ? project
    : { ...project, regionWidthMeters: meters };
}
