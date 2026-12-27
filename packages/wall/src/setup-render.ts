import { clampBox, fixtureBox } from "./fixture-box.ts";
import { hasPlacement } from "./project.ts";
import { normalizeBox } from "./preparation.ts";
import type {
  DetectedFixture,
  Fixture,
  Project,
  RenderVersion,
} from "./schemas.ts";

/**
 * What step 3 renders: the stocked wall (`"stocked"`, a product is placed), the empty setup
 * (`"setup"`, nothing placed but at least one fixture was added; with only detected fixtures the
 * photo already shows the setup) or nothing (`null`).
 */
export function renderKind(project: Project): "setup" | "stocked" | null {
  if (hasPlacement(project)) {
    return "stocked";
  }
  return project.fixtures.some((fixture) => fixture.origin === "added")
    ? "setup"
    : null;
}

/** The version was rendered without any product: no fixture of its snapshot has a placement. */
export function isSetupVersion(version: RenderVersion): boolean {
  return !version.snapshot.fixtures.some((fixture) =>
    fixture.slots.some((slot) => slot !== null),
  );
}

/**
 * The fixture as the photo now shows it: the box the sketch drew, cut to the region. The finish
 * is in the picture now; a fixture from the photo carries none (`canFinish`).
 */
function inPhoto(fixture: Fixture): Fixture {
  const box = fixtureBox(fixture);
  const x = Math.max(box.left, 0);
  const width = Math.min(box.left + box.width, 1) - x;
  const vertical =
    normalizeBox(box.top, box.height) ?? clampBox(box.top, box.height);
  const shown: Fixture = {
    ...fixture,
    origin: "detected",
    x,
    width,
    ...vertical,
  };
  // A local copy, confined to this function: the finish is only taken out of the copy.
  delete shown.finish;
  return shown;
}

/**
 * The kept entry that stands for an added fixture in the photo; the fixture has its box already.
 * It is `empty`: a setup render shows the furniture bare, so a clear holds its pixels.
 */
function entryOf(fixture: Fixture): DetectedFixture {
  return {
    id: fixture.id,
    type: fixture.type,
    x: fixture.x,
    width: fixture.width,
    ...(fixture.y === undefined || fixture.height === undefined
      ? {}
      : { y: fixture.y, height: fixture.height }),
    depth: fixture.depth,
    keep: true,
    empty: true,
  };
}

/**
 * Makes a rendered setup the project's photo, as if the user had uploaded it and said the area
 * was already empty: `baseKey` (a copy of the version's image) is both the photo and the cleared
 * photo, the frame stays. Every fixture the version shows is now one of the photo (`detected`)
 * with the box the sketch drew (`fixtureBox`, cut to the region), first the snapshot's in its
 * order, then the added fixtures that are not in the snapshot, untouched. A fixture keeps its
 * current slots when the current fixture with its id has as many as the snapshot's, else it takes
 * the snapshot's. The list holds the kept entries of the snapshot's fixtures plus one new kept
 * entry for every snapshot fixture without one; the others go, the new photo does not show them.
 * The versions are gone, `adoptDetected` has nothing to change.
 */
export function adoptSetupRender(
  project: Project,
  version: RenderVersion,
  baseKey: string,
): Project {
  const current = new Map(
    project.fixtures.map((fixture) => [fixture.id, fixture]),
  );
  const shown = version.snapshot.fixtures.map((fixture) => {
    const now = current.get(fixture.id);
    const slots =
      now !== undefined && now.slots.length === fixture.slots.length
        ? now.slots
        : fixture.slots;
    return inPhoto({ ...fixture, slots });
  });
  const shownIds = new Set(shown.map((fixture) => fixture.id));
  const kept = project.detected.filter(
    (entry) => entry.keep && shownIds.has(entry.id),
  );
  const keptIds = new Set(kept.map((entry) => entry.id));
  const fresh = shown
    .filter((fixture) => !keptIds.has(fixture.id))
    .map(entryOf);
  return {
    ...project,
    photoUrl: baseKey,
    clearedPhotoUrl: baseKey,
    detected: [...kept, ...fresh],
    fixtures: [
      ...shown,
      ...project.fixtures.filter(
        (fixture) => fixture.origin === "added" && !shownIds.has(fixture.id),
      ),
    ],
    versions: [],
  };
}
