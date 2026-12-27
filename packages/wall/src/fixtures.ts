import { MIN_FIXTURE_HEIGHT, boxOf, clampBox } from "./fixture-box.ts";
import { canFinish } from "./finish.ts";
import { FIXTURE_KINDS, allowsColumns, rowsFor } from "./fixture-kinds.ts";
import { GEOMETRY_TOLERANCE, type Fixture } from "./schemas.ts";
import type { Depth, Finish, FixtureType, Origin } from "./vocab.ts";

export const MIN_FIXTURE_WIDTH = 0.02;

export type ColumnAnchor = "left" | "right";

export type NewFixture = {
  readonly id: string;
  readonly type: FixtureType;
  readonly origin: Origin;
  readonly x: number;
  readonly width: number;
  readonly depth?: Depth;
  /** The sketch box, vertically; used only when both are given. */
  readonly y?: number;
  readonly height?: number;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const finiteOr = (value: number, fallback: number): number =>
  Number.isFinite(value) ? value : fallback;

/**
 * An empty fixture with the type's default columns, clamped so it always fits the region.
 * A position that is not a number counts as 0, a width that is not a number as the minimum.
 * A box (`y` and `height`, both) is clamped into the region; with one of the two it is ignored.
 */
export function createFixture(spec: NewFixture): Fixture {
  const width = clamp(
    finiteOr(spec.width, MIN_FIXTURE_WIDTH),
    MIN_FIXTURE_WIDTH,
    1,
  );
  const columns = FIXTURE_KINDS[spec.type].defaultColumns;
  const rows = rowsFor(spec.type);
  return {
    id: spec.id,
    type: spec.type,
    origin: spec.origin,
    x: clamp(finiteOr(spec.x, 0), 0, 1 - width),
    width,
    depth: spec.depth ?? "wall",
    columns,
    rows,
    slots: Array.from({ length: rows * columns }, () => null),
    ...(spec.y === undefined || spec.height === undefined
      ? {}
      : clampBox(finiteOr(spec.y, 0), finiteOr(spec.height, 0))),
  };
}

/**
 * Changes the column count. A placement survives when its column still exists; rows are
 * kept. A count the type does not allow, or the current one, returns the input unchanged.
 * The width is not touched.
 */
export function resizeFixture(fixture: Fixture, columns: number): Fixture {
  if (columns === fixture.columns || !allowsColumns(fixture.type, columns)) {
    return fixture;
  }
  const slots = Array.from({ length: fixture.rows * columns }, (_, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    return column < fixture.columns
      ? (fixture.slots[row * fixture.columns + column] ?? null)
      : null;
  });
  return { ...fixture, columns, slots };
}

/** The furthest right a fixture of this width can stand without leaving the region. */
const maxX = (width: number): number => Math.max(0, 1 - width);

/**
 * Moves the fixture sideways; `x` is clamped so it stays inside the region. A position that
 * is not a number, or one within the geometry tolerance of the current one, returns the
 * input unchanged, so a step into the edge ends when float dust is all that is left of it.
 */
export function moveFixture(fixture: Fixture, x: number): Fixture {
  if (!Number.isFinite(x)) {
    return fixture;
  }
  const clamped = clamp(x, 0, maxX(fixture.width));
  return Math.abs(clamped - fixture.x) <= GEOMETRY_TOLERANCE
    ? fixture
    : { ...fixture, x: clamped };
}

/**
 * The allowed column count whose width (`pitch * count`) is nearest to `desiredWidth`,
 * among the counts that fit the region; distances within the geometry tolerance are a tie,
 * and a tie goes to the smaller count. A type with one allowed count, or a width that is
 * not a number, gives the current count.
 */
export function snapColumns(fixture: Fixture, desiredWidth: number): number {
  if (!Number.isFinite(desiredWidth) || fixture.columns <= 0) {
    return fixture.columns;
  }
  const pitch = fixture.width / fixture.columns;
  let best = fixture.columns;
  let bestDistance = Number.POSITIVE_INFINITY;
  // Ascending order is what hands a tie to the smaller count; `fixture-kinds.ts` lists the
  // counts that way and its test pins it.
  for (const count of FIXTURE_KINDS[fixture.type].allowedColumns) {
    const width = pitch * count;
    const distance = Math.abs(width - desiredWidth);
    if (
      width <= 1 + GEOMETRY_TOLERANCE &&
      distance < bestDistance - GEOMETRY_TOLERANCE
    ) {
      best = count;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Sets the column count and keeps the column pitch, so the width follows. `anchor` is the
 * edge that stays; `x` is then clamped into the region. A count the type does not allow,
 * the current count, or a width above 1 returns the input unchanged.
 */
export function setColumns(
  fixture: Fixture,
  columns: number,
  anchor: ColumnAnchor,
): Fixture {
  if (columns === fixture.columns || !allowsColumns(fixture.type, columns)) {
    return fixture;
  }
  const width = (fixture.width / fixture.columns) * columns;
  if (width > 1 + GEOMETRY_TOLERANCE) {
    return fixture;
  }
  const fitted = Math.min(width, 1);
  const x = anchor === "left" ? fixture.x : fixture.x + fixture.width - fitted;
  return {
    ...resizeFixture(fixture, columns),
    width: fitted,
    x: clamp(x, 0, maxX(fitted)),
  };
}

export function setDepth(fixture: Fixture, depth: Depth): Fixture {
  return fixture.depth === depth ? fixture : { ...fixture, depth };
}

/**
 * Whether the fixture stands on the floor: a table, a mannequin and a cabinet always, a rail and
 * a shelf only in front (`depth: "front"`); on the wall they may hang at any height.
 */
export function standsOnFloor(fixture: Fixture): boolean {
  return (
    fixture.type === "table" ||
    fixture.type === "mannequin" ||
    fixture.type === "cabinet" ||
    fixture.depth === "front"
  );
}

/**
 * Puts the fixture's bottom edge on `floor`, the height kept; the box is clamped into the region
 * like `clampBox`. A fixture without a box starts from today's box. A floor that is not a number,
 * or a bottom edge already within the geometry tolerance of it, returns the input unchanged.
 */
export function toFloor(fixture: Fixture, floor: number): Fixture {
  if (!Number.isFinite(floor)) {
    return fixture;
  }
  const box = boxOf(fixture);
  const placed = clampBox(floor - box.height, box.height);
  return Math.abs(placed.y - box.y) <= GEOMETRY_TOLERANCE
    ? fixture
    : { ...fixture, ...placed };
}

/**
 * Moves the fixture's box up or down; `y` is clamped so the box stays inside the region. A
 * fixture that stands on the floor (`standsOnFloor`) is returned as it is: its bottom edge does
 * not move. A fixture without a box starts from today's box. A position that is not a number, or
 * one within the geometry tolerance of the current one, returns the input unchanged.
 */
export function moveFixtureY(fixture: Fixture, y: number): Fixture {
  if (!Number.isFinite(y) || standsOnFloor(fixture)) {
    return fixture;
  }
  const box = boxOf(fixture);
  const moved = clampBox(y, box.height);
  return Math.abs(moved.y - box.y) <= GEOMETRY_TOLERANCE
    ? fixture
    : { ...fixture, ...moved };
}

/**
 * Sets the height of the fixture's box, the bottom edge kept: at least `MIN_FIXTURE_HEIGHT`, at
 * most what reaches the region's top. A fixture without a box starts from today's box. A height
 * that is not a number, or one within the geometry tolerance of the current one, returns the
 * input unchanged.
 */
export function setFixtureHeight(fixture: Fixture, height: number): Fixture {
  if (!Number.isFinite(height)) {
    return fixture;
  }
  const box = boxOf(fixture);
  const bottom = box.y + box.height;
  const fitted = clamp(
    height,
    MIN_FIXTURE_HEIGHT,
    Math.max(bottom, MIN_FIXTURE_HEIGHT),
  );
  return Math.abs(fitted - box.height) <= GEOMETRY_TOLERANCE
    ? fixture
    : { ...fixture, y: Math.max(bottom - fitted, 0), height: fitted };
}

/**
 * Sets the fixture's finish; `null` takes it away. A fixture that cannot carry one (`canFinish`),
 * or that already has this one (or none, for `null`), is returned as it is.
 */
export function setFinish(fixture: Fixture, finish: Finish | null): Fixture {
  if (!canFinish(fixture) || fixture.finish === (finish ?? undefined)) {
    return fixture;
  }
  if (finish === null) {
    return Object.fromEntries(
      Object.entries(fixture).filter(([key]) => key !== "finish"),
    ) as Fixture;
  }
  return { ...fixture, finish };
}
