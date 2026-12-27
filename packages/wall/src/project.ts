import { canFinish } from "./finish.ts";
import { FIXTURE_HEIGHT, sketchScale } from "./fixture-box.ts";
import { FIXTURE_KINDS, allowsColumns } from "./fixture-kinds.ts";
import {
  createFixture,
  moveFixture,
  setColumns,
  setFinish,
  setFixtureHeight,
} from "./fixtures.ts";
import {
  GEOMETRY_TOLERANCE,
  MAX_INTENSITY,
  MAX_KELVIN,
  MIN_INTENSITY,
  MIN_KELVIN,
  type Fixture,
  type Light,
  type Project,
} from "./schemas.ts";
import type { Depth, Finish, FixtureType } from "./vocab.ts";

export const DEFAULT_LIGHT: Light = { kelvin: 3500, intensity: 80 };

/** A cabinet only ever comes from the photo, so it cannot be added. */
export const ADDABLE_FIXTURE_TYPES = [
  "rail",
  "mannequin",
  "table",
  "shelf",
] as const satisfies readonly FixtureType[];
export type AddableFixtureType = (typeof ADDABLE_FIXTURE_TYPES)[number];

/** Widths of a new fixture as a fraction of the region, for the default column count. */
export const DEFAULT_FIXTURE_WIDTH: Readonly<
  Record<AddableFixtureType, number>
> = {
  rail: 0.28,
  table: 0.3,
  shelf: 0.21,
  mannequin: 0.11,
};

/** Where a new fixture stands when that place is free, and where it falls back to. */
const NEW_FIXTURE_X = 0.4;

const overlaps = (x: number, width: number, other: Fixture): boolean =>
  x < other.x + other.width - GEOMETRY_TOLERANCE &&
  other.x < x + width - GEOMETRY_TOLERANCE;

/**
 * Where a new fixture of this width can stand without touching another: at 0.4 when that is
 * free, else in the first gap from the left that is wide enough. `null` when there is no
 * such place; `draftFixture` then puts the fixture at 0.4 on top of whatever stands there.
 * Every fixture counts, whatever its depth.
 */
export function freeFixtureX(
  fixtures: readonly Fixture[],
  width: number,
): number | null {
  if (!fixtures.some((fixture) => overlaps(NEW_FIXTURE_X, width, fixture))) {
    return NEW_FIXTURE_X;
  }
  let cursor = 0;
  const bySide = [...fixtures].sort((a, b) => a.x - b.x);
  for (const fixture of bySide) {
    if (fixture.x - cursor >= width - GEOMETRY_TOLERANCE) {
      return cursor;
    }
    cursor = Math.max(cursor, fixture.x + fixture.width);
  }
  return 1 - cursor >= width - GEOMETRY_TOLERANCE ? cursor : null;
}

export function createProject(id: string): Project {
  return {
    id,
    photoUrl: null,
    region: null,
    detected: [],
    clearedPhotoUrl: null,
    removeUnlisted: false,
    fixtures: [],
    light: { ...DEFAULT_LIGHT },
    versions: [],
  };
}

/** Only fixtures the user added can be deleted; detected ones are unchecked instead. */
export function canDelete(fixture: Fixture): boolean {
  return fixture.origin === "added";
}

export function removeFixture(project: Project, fixtureId: string): Project {
  const target = project.fixtures.find((fixture) => fixture.id === fixtureId);
  if (target === undefined || !canDelete(target)) {
    return project;
  }
  return {
    ...project,
    fixtures: project.fixtures.filter((fixture) => fixture.id !== fixtureId),
  };
}

/** Applies a fixture rule to one fixture; an unknown id or an unchanged fixture gives the project itself. */
export function updateFixture(
  project: Project,
  fixtureId: string,
  change: (fixture: Fixture) => Fixture,
): Project {
  const target = project.fixtures.find((fixture) => fixture.id === fixtureId);
  if (target === undefined) {
    return project;
  }
  const changed = change(target);
  if (changed === target) {
    return project;
  }
  return {
    ...project,
    fixtures: project.fixtures.map((fixture) =>
      fixture === target ? changed : fixture,
    ),
  };
}

/** The box of a new fixture at the photo's scale, or nothing when no fixture gives a scale. */
function onPhotoScale(
  fixtures: readonly Fixture[],
  type: AddableFixtureType,
): { readonly y?: number; readonly height?: number } {
  const photo = sketchScale(fixtures);
  if (photo === null) {
    return {};
  }
  const height = FIXTURE_HEIGHT[type] * photo.scale;
  return { y: photo.floor - height, height };
}

/**
 * What a new fixture is while the user sets it up: the type, the column count, the depth and,
 * once the user has set them, the height and the finish. Nothing of it is in the project until
 * `placeFixture`.
 */
export type FixtureDraft = {
  readonly type: AddableFixtureType;
  /** One of the type's allowed column counts. */
  readonly columns: number;
  readonly depth: Depth;
  /** A fraction of the region's height; without it the photo's scale decides, as today. */
  readonly height?: number;
  /** Only on a type that can carry one (`canFinish`); without it the fixture has no finish. */
  readonly finish?: Finish;
};

/** What `changeDraft` takes; a `finish` of `null` takes the finish away. */
export type DraftChange = Partial<
  Pick<FixtureDraft, "columns" | "depth" | "height">
> & {
  readonly finish?: Finish | null;
};

const carriesFinish = (type: AddableFixtureType): boolean =>
  canFinish({ type, origin: "added" });

/**
 * The type with its default column count, on the wall unless `depth` says otherwise. A `finish`
 * stays only where the type can carry one.
 */
export function newDraft(
  type: AddableFixtureType,
  depth: Depth = "wall",
  finish?: Finish,
): FixtureDraft {
  return {
    type,
    columns: FIXTURE_KINDS[type].defaultColumns,
    depth,
    ...(finish !== undefined && carriesFinish(type) ? { finish } : {}),
  };
}

/**
 * A count the type does not allow and a height that is not a number are dropped, and so is a
 * finish on a type that cannot carry one.
 */
export function changeDraft(
  draft: FixtureDraft,
  change: DraftChange,
): FixtureDraft {
  const { columns, depth, height, finish } = change;
  const { finish: current, ...rest } = draft;
  const kept = finish === undefined ? current : (finish ?? undefined);
  return {
    ...rest,
    ...(columns !== undefined && allowsColumns(draft.type, columns)
      ? { columns }
      : {}),
    ...(depth === undefined ? {} : { depth }),
    ...(height !== undefined && Number.isFinite(height) ? { height } : {}),
    ...(kept !== undefined && carriesFinish(draft.type)
      ? { finish: kept }
      : {}),
  };
}

/**
 * The draft as an added, empty fixture at its start place: in a free place for its width, else at
 * 0.4. Built from the rules (`createFixture`, `setColumns`, `setFixtureHeight`, `moveFixture`).
 * When the photo's rails, mannequins or cabinets have a box, the fixture takes their scale: its
 * height is the type's height times the scale, and it stands on their floor (`sketchScale`),
 * unless the draft has a height of its own, which keeps that bottom edge. The draft's finish is
 * applied by `setFinish`.
 */
export function draftFixture(
  fixtures: readonly Fixture[],
  id: string,
  draft: FixtureDraft,
): Fixture {
  const base = createFixture({
    id,
    type: draft.type,
    origin: "added",
    x: 0,
    width: DEFAULT_FIXTURE_WIDTH[draft.type],
    depth: draft.depth,
    ...onPhotoScale(fixtures, draft.type),
  });
  const wide = setColumns(base, draft.columns, "left");
  const sized =
    draft.height === undefined ? wide : setFixtureHeight(wide, draft.height);
  return setFinish(
    moveFixture(sized, freeFixtureX(fixtures, sized.width) ?? NEW_FIXTURE_X),
    draft.finish ?? null,
  );
}

/** Appends the fixture; a used id changes nothing. */
export function placeFixture(project: Project, fixture: Fixture): Project {
  if (project.fixtures.some(({ id }) => id === fixture.id)) {
    return project;
  }
  return { ...project, fixtures: [...project.fixtures, fixture] };
}

const clampTo = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Each finite value is clamped to its range, one that is not a number is ignored. */
export function setLight(project: Project, change: Partial<Light>): Project {
  const kelvin =
    change.kelvin !== undefined && Number.isFinite(change.kelvin)
      ? clampTo(change.kelvin, MIN_KELVIN, MAX_KELVIN)
      : project.light.kelvin;
  const intensity =
    change.intensity !== undefined && Number.isFinite(change.intensity)
      ? clampTo(change.intensity, MIN_INTENSITY, MAX_INTENSITY)
      : project.light.intensity;
  if (
    kelvin === project.light.kelvin &&
    intensity === project.light.intensity
  ) {
    return project;
  }
  return { ...project, light: { kelvin, intensity } };
}

/** At least one slot of any fixture is occupied. */
export function hasPlacement(project: Project): boolean {
  return project.fixtures.some((fixture) =>
    fixture.slots.some((slot) => slot !== null),
  );
}
