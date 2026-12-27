import {
  FIXTURE_HEIGHT,
  FRONT_DROP,
  TABLE_BODY_FROM,
  clampBox,
  fixtureBox,
  DEFAULT_FIGURE,
  type Depth,
  type Figure,
  type Fixture,
  type FixtureType,
  type FractionBox,
  type Placement,
} from "@vm-planner/wall";
import { hangGroup } from "./hang-group.ts";

export { FIXTURE_HEIGHT, FRONT_DROP, fixtureBox };

/** A rectangle as fractions of its parent's box; the origin is the parent's top left. */
export type Box = FractionBox;

/** A slot's box inside its fixture; a mannequin's top slot has rounded top corners. */
export type SlotBox = Box & { readonly roundedTop: boolean };

/** A bar and an ellipse are filled; a frame is `paper` with a border, open at the bottom. */
export type BodyPart = {
  readonly shape: "bar" | "ellipse" | "frame";
  readonly box: Box;
};

const BAND_START = 0.05;
const BAND_END = 0.95;
const SLOT_FILL = 0.9;

/**
 * The fixture a vertical action starts from. A detected fixture in front without a box of its
 * own is drawn taller and lower than `boxOf` says, so the first press would shrink it and make
 * it jump; this one carries the drawn height instead, pushed inside the region, which is where a
 * stored box must lie. Only `y` and `height` are stored: `x` and `width` also feed the free-place
 * search, the columns' pitch and the text of the render, so the fixture narrows to its own width
 * on the first press. Every other fixture is returned as it is.
 */
export function withDrawnBox(fixture: Fixture): Fixture {
  if (
    fixture.origin !== "detected" ||
    fixture.depth !== "front" ||
    fixture.y !== undefined
  ) {
    return fixture;
  }
  const drawn = fixtureBox(fixture);
  return { ...fixture, ...clampBox(drawn.top, drawn.height) };
}

const LEVEL_WALL = 0;
const LEVEL_FRONT = 1;
const LEVEL_SELECTED = 2;
const LEVEL_REACHED = 3;

/**
 * Wall below front, and the selected fixture above both, so its slots can be reached even
 * when another fixture stands over it. The fixture a carried piece has reached (`reachOf`) is
 * above the selected one. Fixtures with the same level keep their order in the DOM.
 */
export function stackLevel(
  depth: Depth,
  selected: boolean,
  reached = false,
): number {
  if (reached) {
    return LEVEL_REACHED;
  }
  if (selected) {
    return LEVEL_SELECTED;
  }
  return depth === "front" ? LEVEL_FRONT : LEVEL_WALL;
}

const RAIL_BAR = 0.02;
const RAIL_POST = 0.02;
const TABLE_TOP = { from: TABLE_BODY_FROM, to: 0.51 } as const;
const TABLE_LEG = { inset: 0.06, width: 0.03 } as const;
const BOARD = 0.02;
const SHELF_ROWS = 3;
const HEAD = { width: 0.3, height: 0.1 } as const;
const POLE = { width: 0.06, from: 0.87, to: 0.97 } as const;
const BASE = { width: 0.63, from: 0.97 } as const;
const CENTRE_LINE = 0.01;

const centred = (width: number): number => (1 - width) / 2;

/** What the fixture is made of, as boxes inside its own box. */
export function bodyParts(type: FixtureType): readonly BodyPart[] {
  switch (type) {
    case "rail":
      return [
        { shape: "bar", box: { left: 0, top: 0, width: 1, height: RAIL_BAR } },
        {
          shape: "bar",
          box: { left: 0, top: 0, width: RAIL_POST, height: 1 },
        },
        {
          shape: "bar",
          box: { left: 1 - RAIL_POST, top: 0, width: RAIL_POST, height: 1 },
        },
      ];
    case "table":
      return [
        {
          shape: "bar",
          box: {
            left: 0,
            top: TABLE_TOP.from,
            width: 1,
            height: TABLE_TOP.to - TABLE_TOP.from,
          },
        },
        {
          shape: "bar",
          box: {
            left: TABLE_LEG.inset,
            top: TABLE_TOP.to,
            width: TABLE_LEG.width,
            height: 1 - TABLE_TOP.to,
          },
        },
        {
          shape: "bar",
          box: {
            left: 1 - TABLE_LEG.inset - TABLE_LEG.width,
            top: TABLE_TOP.to,
            width: TABLE_LEG.width,
            height: 1 - TABLE_TOP.to,
          },
        },
      ];
    case "shelf":
      return [
        { shape: "frame", box: { left: 0, top: 0, width: 1, height: 1 } },
        ...Array.from({ length: SHELF_ROWS }, (_, row) => ({
          shape: "bar" as const,
          box: {
            left: 0,
            top: (row + 1) / SHELF_ROWS - BOARD,
            width: 1,
            height: BOARD,
          },
        })),
      ];
    case "mannequin":
      return [
        {
          shape: "ellipse",
          box: { left: centred(HEAD.width), top: 0, ...HEAD },
        },
        {
          shape: "bar",
          box: {
            left: centred(POLE.width),
            top: POLE.from,
            width: POLE.width,
            height: POLE.to - POLE.from,
          },
        },
        {
          shape: "bar",
          box: {
            left: centred(BASE.width),
            top: BASE.from,
            width: BASE.width,
            height: 1 - BASE.from,
          },
        },
      ];
    case "cabinet":
      return [
        { shape: "frame", box: { left: 0, top: 0, width: 1, height: 1 } },
        {
          shape: "bar",
          box: {
            left: centred(CENTRE_LINE),
            top: 0,
            width: CENTRE_LINE,
            height: 1,
          },
        },
      ];
  }
}

const RAIL_ROW = { top: 0.02, height: 0.65 } as const;
/** The table's goods zone ends on the table top: the lowest parcel stands on it. */
const TABLE_ROW = { top: 0, height: TABLE_BODY_FROM } as const;
const SHELF_ROW = { offset: 0.03, height: 0.29 } as const;

/**
 * Where the figure wears its pieces (`FIGURE_PATHS` in the sketch's bodies): the top from the
 * shoulders to the hip, as wide as the shoulders with the arms; the bottom from the waist, just
 * under the top's lower edge, to the ankles, as wide as the legs; the head over the figure's head,
 * ending above the top. The vertical extents are the same for both figures; a woman's boxes are
 * narrower: her arms span x 18 to 82 of 100, her hips 28 to 72, a man's arms 5 to 95.
 */
const MANNEQUIN_SLOTS: Readonly<Record<Figure, readonly SlotBox[]>> = {
  man: [
    {
      left: centred(0.94),
      top: 0.133,
      width: 0.94,
      height: 0.33,
      roundedTop: true,
    },
    {
      left: centred(0.86),
      top: 0.455,
      width: 0.86,
      height: 0.495,
      roundedTop: false,
    },
    {
      left: centred(0.6),
      top: 0,
      width: 0.6,
      height: 0.095,
      roundedTop: true,
    },
  ],
  woman: [
    {
      left: centred(0.64),
      top: 0.133,
      width: 0.64,
      height: 0.33,
      roundedTop: true,
    },
    {
      left: centred(0.5),
      top: 0.455,
      width: 0.5,
      height: 0.495,
      roundedTop: false,
    },
    {
      left: centred(0.6),
      top: 0,
      width: 0.6,
      height: 0.095,
      roundedTop: true,
    },
  ],
};

/** Where a row of a rail, table or shelf starts and how high it is. */
function rowBand(
  type: FixtureType,
  row: number,
): { readonly top: number; readonly height: number } {
  if (type === "shelf") {
    return {
      top: row / SHELF_ROWS + SHELF_ROW.offset,
      height: SHELF_ROW.height,
    };
  }
  return type === "rail" ? RAIL_ROW : TABLE_ROW;
}

/**
 * The slots' boxes inside the fixture's box, in slot index order (`row * columns + column`).
 * The band from 0.05 to 0.95 is cut into one equal cell per column; a slot is centred in its
 * cell and takes 0.9 of it. A cabinet has none. A mannequin's boxes follow its figure.
 */
export function slotBoxes(
  fixture: Fixture,
  figure: Figure = DEFAULT_FIGURE,
): readonly SlotBox[] {
  if (fixture.type === "cabinet") {
    return [];
  }
  if (fixture.type === "mannequin") {
    return MANNEQUIN_SLOTS[figure].slice(0, fixture.slots.length);
  }
  const cell = (BAND_END - BAND_START) / fixture.columns;
  return fixture.slots.map((_, index) => {
    const row = Math.floor(index / fixture.columns);
    const column = index % fixture.columns;
    return {
      left: BAND_START + cell * (column + centred(SLOT_FILL)),
      width: cell * SLOT_FILL,
      ...rowBand(fixture.type, row),
      roundedTop: false,
    };
  });
}

/** The pointer's box for each place; a table's slot remains the frame for its ware. */
export function placeBoxes(
  fixture: Fixture,
  figure: Figure = DEFAULT_FIGURE,
): readonly SlotBox[] {
  const slots = slotBoxes(fixture, figure);
  if (fixture.type !== "table") {
    return slots;
  }
  return slots.map((slot, index) => {
    const placement = fixture.slots[index];
    const marks =
      placement === null || placement === undefined
        ? []
        : placementMarks(placement);
    // A standing accessory has no marks but is drawn up to the slot's full height.
    const share =
      placement?.display === "standing"
        ? 1
        : Math.max(
            FOLDED.single,
            marks.length === 0
              ? 0
              : 1 - Math.min(...marks.map(({ top }) => top)),
          );
    const height = slot.height * share;
    return {
      left: slot.left,
      top: slot.top + slot.height - height,
      width: slot.width,
      height,
      roundedTop: slot.roundedTop,
    };
  });
}

/** Express a mark from the slot's coordinates in the place's coordinates. */
export function markIn(place: Box, slot: Box, mark: Box): Box {
  if (
    place.left === slot.left &&
    place.top === slot.top &&
    place.width === slot.width &&
    place.height === slot.height
  ) {
    return mark;
  }
  return {
    left: (slot.left + mark.left * slot.width - place.left) / place.width,
    top: (slot.top + mark.top * slot.height - place.top) / place.height,
    width: (mark.width * slot.width) / place.width,
    height: (mark.height * slot.height) / place.height,
  };
}

const HANGING = { top: 0, height: 0.87 } as const;

/** The marks of a hanging group, back to front: the frontal piece, when there is one, is last. */
const hangingMarks = (
  display: "hanging_front" | "hanging_side",
  quantity: number,
): readonly Box[] =>
  hangGroup(display, quantity).pieces.map(({ left, width }) => ({
    left,
    width,
    ...HANGING,
  }));
const FOLDED = {
  width: 0.79,
  single: 0.19,
  stackBar: 0.125,
  gap: 0.016,
} as const;
const FLAT = { width: 0.96, height: 0.08 } as const;

/**
 * The bars that show a placement, as boxes inside its slot, back to front. `worn` has none; a
 * hanging placement has one per piece.
 */
export function placementMarks(placement: Placement): readonly Box[] {
  switch (placement.display) {
    case "hanging_front":
      return hangingMarks(placement.display, placement.quantity);
    case "hanging_side":
      return hangingMarks(placement.display, placement.quantity);
    case "folded_single":
      return [
        {
          left: centred(FOLDED.width),
          top: 1 - FOLDED.single,
          width: FOLDED.width,
          height: FOLDED.single,
        },
      ];
    case "folded_stack":
      return Array.from({ length: placement.quantity }, (_, index) => ({
        left: centred(FOLDED.width),
        top: 1 - (index + 1) * FOLDED.stackBar - index * FOLDED.gap,
        width: FOLDED.width,
        height: FOLDED.stackBar,
      }));
    case "flat":
      return [
        {
          left: centred(FLAT.width),
          top: 1 - FLAT.height,
          width: FLAT.width,
          height: FLAT.height,
        },
      ];
    case "worn":
    case "standing":
      return [];
  }
}
