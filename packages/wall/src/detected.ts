import { sketchBoxOf, type VerticalBox } from "./fixture-box.ts";
import { createFixture } from "./fixtures.ts";
import type { DetectedFixture, Project } from "./schemas.ts";

/** The sketch box of an entry that reports `y` and `height` (both), else `undefined`. */
function entryBox(entry: DetectedFixture): VerticalBox | undefined {
  return entry.y === undefined || entry.height === undefined
    ? undefined
    : sketchBoxOf(entry.type, entry.y, entry.height);
}

/**
 * `false` clears the flag and removes the fixture with that id together with its
 * placements; `true` only sets the flag. An unknown id returns the input unchanged.
 */
export function setDetectedKeep(
  project: Project,
  detectedId: string,
  keep: boolean,
): Project {
  const entry = project.detected.find((item) => item.id === detectedId);
  if (entry === undefined) {
    return project;
  }
  const hasFixture = project.fixtures.some((item) => item.id === detectedId);
  if (entry.keep === keep && (keep || !hasFixture)) {
    return project;
  }
  return {
    ...project,
    detected: project.detected.map((item) =>
      item.id === detectedId ? { ...item, keep } : item,
    ),
    fixtures: keep
      ? project.fixtures
      : project.fixtures.filter((item) => item.id !== detectedId),
  };
}

/**
 * Brings the fixtures in line with the kept entries: a fresh empty fixture (same id, type,
 * x, width and, when the entry reports `y` and `height`, its sketch box) for every kept entry that
 * has none, in `detected` order, and no detected-origin fixture without a kept entry. A detected
 * fixture that has no box gets the entry's; a box already there stays. Everything else stays as it is.
 */
export function adoptDetected(project: Project): Project {
  const keptIds = new Set(
    project.detected.filter((entry) => entry.keep).map((entry) => entry.id),
  );
  const entries = new Map(project.detected.map((entry) => [entry.id, entry]));
  const kept = project.fixtures.filter(
    (fixture) => fixture.origin !== "detected" || keptIds.has(fixture.id),
  );
  const survivors = kept.map((fixture) => {
    const entry = entries.get(fixture.id);
    const box =
      fixture.origin === "detected" &&
      fixture.y === undefined &&
      entry !== undefined
        ? entryBox(entry)
        : undefined;
    return box === undefined ? fixture : { ...fixture, ...box };
  });
  const existingIds = new Set(survivors.map((fixture) => fixture.id));
  const added = project.detected
    .filter((entry) => entry.keep && !existingIds.has(entry.id))
    .map((entry) =>
      createFixture({
        id: entry.id,
        type: entry.type,
        origin: "detected",
        x: entry.x,
        width: entry.width,
        ...(entry.depth === undefined ? {} : { depth: entry.depth }),
        ...entryBox(entry),
      }),
    );
  if (
    added.length === 0 &&
    survivors.every((fixture, index) => fixture === kept[index]) &&
    survivors.length === project.fixtures.length
  ) {
    return project;
  }
  return { ...project, fixtures: [...survivors, ...added] };
}
