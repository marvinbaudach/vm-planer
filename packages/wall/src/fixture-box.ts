import { FIXTURE_KINDS } from "./fixture-kinds.ts";
import type { Fixture } from "./schemas.ts";
import type { FixtureType } from "./vocab.ts";

/** The fixture's height as a fraction of the region's height, by type. */
export const FIXTURE_HEIGHT: Readonly<Record<FixtureType, number>> = {
  rail: 0.47,
  table: 0.29,
  shelf: 0.45,
  mannequin: 0.47,
  cabinet: 0.41,
};

/** Where a table's top starts inside its sketch box; above it is the goods zone. */
export const TABLE_BODY_FROM = 0.47;

/** The least height of a fixture's box, as a fraction of the region's height. */
export const MIN_FIXTURE_HEIGHT = 0.05;

/** How near a dragged or new fixture's bottom edge must come to a line to snap to it, as a fraction of the region's height. */
export const SNAP_DISTANCE = 0.03;

/** A fixture's sketch box, vertically: both as fractions of the region's height. */
export type VerticalBox = { readonly y: number; readonly height: number };

/** What the scale of the photo's own fixtures gives a new one: its height factor and its floor. */
export type SketchScale = { readonly scale: number; readonly floor: number };

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Today's box: the type's height, standing on the region's bottom edge. */
export function defaultBox(type: FixtureType): VerticalBox {
  const height = FIXTURE_HEIGHT[type];
  return { y: 1 - height, height };
}

/** The fixture's own box, or today's box by type when it has none. */
export function boxOf(fixture: Fixture): VerticalBox {
  return fixture.y === undefined || fixture.height === undefined
    ? defaultBox(fixture.type)
    : { y: fixture.y, height: fixture.height };
}

/** A box inside the region: the height from `MIN_FIXTURE_HEIGHT` to 1, then `y` from 0 to what fits. */
export function clampBox(y: number, height: number): VerticalBox {
  const fitted = clamp(height, MIN_FIXTURE_HEIGHT, 1);
  return { y: clamp(y, 0, 1 - fitted), height: fitted };
}

/**
 * The sketch box of a detected box. Rail, mannequin and cabinet: the box as it is. A table:
 * the detected box is the table itself, so the box grows upward by the goods zone, the bottom edge
 * kept and the top cut at the region's top, which lets the slots end on the table top. A shelf:
 * the detected box frames the boards, the top board to the bottom board, while the sketch's boards
 * lie at 1/rows, 2/rows ... 1 of its box, the top row's compartment above the top board
 * included. So the box grows upward by one row pitch (the boards' distance), the bottom edge
 * kept and the top cut at the region's top, where the rows are squeezed.
 */
export function sketchBoxOf(
  type: FixtureType,
  y: number,
  height: number,
): VerticalBox {
  const detected = clampBox(y, height);
  const bottom = detected.y + detected.height;
  if (type === "table") {
    const top = Math.max(0, bottom - detected.height / (1 - TABLE_BODY_FROM));
    return { y: top, height: bottom - top };
  }
  if (type === "shelf") {
    const pitch = detected.height / (FIXTURE_KINDS.shelf.rows - 1);
    const top = Math.max(0, detected.y - pitch);
    return { y: top, height: bottom - top };
  }
  return detected;
}

/** A rectangle as fractions of its parent's box; the origin is the parent's top left. */
export type FractionBox = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

/** A fixture "Davor im Raum" is drawn this much larger, around its bottom centre. */
const FRONT_SCALE = 1.12;
/** ... and this much lower, as a fraction of the region's height. */
export const FRONT_DROP = 0.09;

/**
 * The fixture's box as fractions of the region (left and width of its width, top and height of
 * its height): the box the sketch draws. Without a box of its own it stands on the region's
 * bottom edge with the height of its type; with one (`y` and `height`) it is there. In front of
 * the wall it is larger and lower, but never outside the region: the scale shrinks until the
 * box fits, the left edge and the bottom edge are clamped, and a top that would lie above the
 * region is cut at 0. A fixture from the photo with a box is not drawn larger, because the box
 * is where it stands in the photo, and then `front` only changes the drawing order.
 */
export function fixtureBox(fixture: Fixture): FractionBox {
  const { y, height } = boxOf(fixture);
  const hasBox = fixture.y !== undefined;
  if (fixture.depth === "wall" || (hasBox && fixture.origin === "detected")) {
    return { left: fixture.x, top: y, width: fixture.width, height };
  }
  const scale = Math.min(FRONT_SCALE, 1 / fixture.width, 1 / height);
  const width = fixture.width * scale;
  const scaledHeight = height * scale;
  const bottom = Math.min((hasBox ? y + height : 1) + FRONT_DROP, 1);
  const fitsAbove = bottom - scaledHeight >= 0;
  return {
    left: clamp(fixture.x + (fixture.width - width) / 2, 0, 1 - width),
    top: fitsAbove ? bottom - scaledHeight : 0,
    width,
    height: fitsAbove ? scaledHeight : bottom,
  };
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

const SCALED_TYPES: readonly FixtureType[] = ["rail", "mannequin", "cabinet"];

/**
 * The photo's scale for a new fixture: the median of `height / FIXTURE_HEIGHT[type]` and the
 * median of `y + height` over the detected rails, mannequins and cabinets that have a box.
 * `null` when there is none.
 */
export function sketchScale(fixtures: readonly Fixture[]): SketchScale | null {
  const known = fixtures.filter(
    (fixture) =>
      fixture.origin === "detected" &&
      SCALED_TYPES.includes(fixture.type) &&
      fixture.y !== undefined &&
      fixture.height !== undefined,
  );
  if (known.length === 0) {
    return null;
  }
  const boxes = known.map((fixture) => ({
    type: fixture.type,
    ...boxOf(fixture),
  }));
  return {
    scale: median(boxes.map((box) => box.height / FIXTURE_HEIGHT[box.type])),
    floor: median(boxes.map((box) => box.y + box.height)),
  };
}

/** The line the photo's fixtures stand on (`sketchScale`), or the region's bottom edge. */
export function floorLine(fixtures: readonly Fixture[]): number {
  return sketchScale(fixtures)?.floor ?? 1;
}

/** `value`, or the nearest of `lines` that lies within `SNAP_DISTANCE` of it. */
export function snapTo(value: number, lines: readonly number[]): number {
  let best = value;
  let bestDistance = SNAP_DISTANCE;
  for (const line of lines) {
    const distance = Math.abs(line - value);
    if (distance <= bestDistance) {
      best = line;
      bestDistance = distance;
    }
  }
  return best;
}
