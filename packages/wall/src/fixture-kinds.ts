import type { Display, FixtureType } from "./vocab.ts";

export const MIN_STACK = 2;
export const MAX_STACK = 6;
export const MIN_HANG = 2;
export const MAX_HANG = 6;
export const DEFAULT_HANG = 3;

export type FixtureKind = {
  readonly allowedDisplays: readonly Display[];
  readonly allowedColumns: readonly number[];
  readonly defaultColumns: number;
  readonly rows: number;
};

// `standing` comes last, so a garment's first display stays `folded_single`; only an accessory
// takes it (`displaysFor`).
const SURFACE_DISPLAYS: readonly Display[] = [
  "folded_single",
  "folded_stack",
  "flat",
  "standing",
];

/** What each fixture type can hold. A cabinet has no slots at all. */
export const FIXTURE_KINDS: Readonly<Record<FixtureType, FixtureKind>> = {
  rail: {
    allowedDisplays: ["hanging_front", "hanging_side"],
    allowedColumns: [2, 4, 6],
    defaultColumns: 4,
    rows: 1,
  },
  table: {
    allowedDisplays: SURFACE_DISPLAYS,
    allowedColumns: [2, 3, 4],
    defaultColumns: 3,
    rows: 1,
  },
  shelf: {
    allowedDisplays: SURFACE_DISPLAYS,
    allowedColumns: [1, 2, 3],
    defaultColumns: 2,
    rows: 3,
  },
  // One column, three rows: upper body, legs and head.
  mannequin: {
    allowedDisplays: ["worn"],
    allowedColumns: [1],
    defaultColumns: 1,
    rows: 3,
  },
  cabinet: {
    allowedDisplays: [],
    allowedColumns: [0],
    defaultColumns: 0,
    rows: 0,
  },
};

export function rowsFor(type: FixtureType): number {
  return FIXTURE_KINDS[type].rows;
}

export function allowsColumns(type: FixtureType, columns: number): boolean {
  return FIXTURE_KINDS[type].allowedColumns.includes(columns);
}

export function allowsDisplay(type: FixtureType, display: Display): boolean {
  return FIXTURE_KINDS[type].allowedDisplays.includes(display);
}

/**
 * The quantity a placement of this display may hold: a folded stack 2 to 6, a hanging piece
 * 2 to 6 (a garment never hangs alone), every other display exactly 1. The only statement of the
 * rule.
 */
export function quantityRange(display: Display): {
  readonly min: number;
  readonly max: number;
} {
  switch (display) {
    case "folded_stack":
      return { min: MIN_STACK, max: MAX_STACK };
    case "hanging_front":
    case "hanging_side":
      return { min: MIN_HANG, max: MAX_HANG };
    default:
      return { min: 1, max: 1 };
  }
}

/**
 * A hanging piece stored as exactly 1 (the old valid quantity, from before a section held several
 * pieces) takes `DEFAULT_HANG`; every other quantity is returned as it is, so 0 and negative
 * ones still fail the check. The one place old data is raised.
 */
export function raiseHangingQuantity(
  display: Display,
  quantity: number,
): number {
  return isHanging(display) && quantity === 1 ? DEFAULT_HANG : quantity;
}

/** Whether the display hangs a piece on a rail. */
export function isHanging(display: Display): boolean {
  return display === "hanging_front" || display === "hanging_side";
}
