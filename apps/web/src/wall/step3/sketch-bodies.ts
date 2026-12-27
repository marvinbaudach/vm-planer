import {
  DEFAULT_FIGURE,
  TABLE_BODY_FROM,
  type Figure,
  type Fixture,
} from "@vm-planner/wall";
import {
  FIGURE,
  FIGURE_EDGE,
  METAL,
  WHITE,
  WHITE_EDGE,
  ownPaint,
  plain,
  type DrawOp,
  type Edge,
  type Ink,
  type Paint,
  type Rect,
} from "./sketch-ops.ts";

const MIN_PART = 2;
const SHELF_ROWS = 3;
const SHADOW_HEIGHT = 0.04;
const SHADOW_SPREAD = 0.05;
const EDGE_LINE = 1;
const FIGURE_LINE = 1.5;

const edge: Edge = { color: WHITE_EDGE, width: EDGE_LINE };

/** The paint of today's rail, and of today's table and shelf. */
const RAIL_PAINT: Paint = { fill: METAL, edge: null };
const BOARD_PAINT: Paint = { fill: WHITE, edge };

const part = (px: number): number => Math.max(px, MIN_PART);

/**
 * The figure of a mannequin, in a 100 by 300 view box: a head and one outline of the neck, the
 * shoulders, the arms hanging beside the torso and the legs. A woman's is slim, with a waist and wider
 * hips, a man's wider shoulders and a straight torso.
 */
export const FIGURE_VIEW = { width: 100, height: 300 } as const;
export const FIGURE_PATHS: Readonly<Record<Figure, string>> = {
  woman: [
    "M39.5 19.5A10.5 16.5 0 1 1 60.5 19.5A10.5 16.5 0 1 1 39.5 19.5Z",
    "M50 30L53.6 30C53.6 38 54.8 42 59.6 44C66 45.5 71.6 47 74 54C76 63 76 80 76.8 95C77.6 108 79.6 122 80.8 136C81.6 142 81.6 150 79.6 154C77.6 156 75.6 152 75.6 146L75.2 137C73.6 122 71.6 108 70.8 96C70 84 69.2 72 67.6 63C69.2 72 68.8 82 66 90C64 96 63.2 100 63.2 104C63.2 116 70.4 126 71.6 142C72.4 160 69.2 192 65.2 216C64 230 64.8 246 61.6 270L61.6 279C63.6 281 66 283 66 285L54.4 285L54.8 270C55.2 252 54 234 53.6 218C53.2 195 52 172 50.8 152L50 150L49.2 152C48 172 46.8 195 46.4 218C46 234 44.8 252 45.2 270L45.6 285L34 285C34 283 36.4 281 38.4 279L38.4 270C35.2 246 36 230 34.8 216C30.8 192 27.6 160 28.4 142C29.6 126 36.8 116 36.8 104C36.8 100 36 96 34 90C31.2 82 30.8 72 32.4 63C30.8 72 30 84 29.2 96C28.4 108 26.4 122 24.8 137L24.4 146C24.4 152 22.4 156 20.4 154C18.4 150 18.4 142 19.2 136C20.4 122 22.4 108 23.2 95C24 80 24 63 26 54C28.4 47 34 45.5 40.4 44C45.2 42 46.4 38 46.4 30L50 30Z",
  ].join(""),
  man: [
    "M37.5 19A12.5 18 0 1 1 62.5 19A12.5 18 0 1 1 37.5 19Z",
    "M50 30L55.5 30C55.5 38 57 41 64 43C74 44.5 84 46 88 54C90.5 63 89.5 80 90.5 95C91.5 108 93 122 94 136C95 142 95 150 92 154C89 156 86.5 152 86.5 146L86 137C84 122 82 108 80.5 96C79.5 84 78.5 72 77 63C76.5 76 74 95 73 110C72.5 120 74 132 75 142C76 160 74 190 71 215C70 228 71 245 68 268L68 278C71 280 74 283 74 285L57 285L58 268C58 250 57 232 56.5 218C56 195 53.5 170 51.5 150L50 148L48.5 150C46.5 170 44 195 43.5 218C43 232 42 250 42 268L43 285L26 285C26 283 29 280 32 278L32 268C29 245 30 228 29 215C26 190 24 160 25 142C26 132 27.5 120 27 110C26 95 23.5 76 23 63C21.5 72 20.5 84 19.5 96C18 108 16 122 14 137L13.5 146C13.5 152 11 156 8 154C5 150 5 142 6 136C7 122 8.5 108 9.5 95C10.5 80 9.5 63 12 54C16 46 26 44.5 36 43C43 41 44.5 38 44.5 30L50 30Z",
  ].join(""),
};
const BASE = { left: 0.2, width: 0.6, height: 0.045 } as const;

function shadow(rect: Rect): DrawOp {
  const height = part(rect.height * SHADOW_HEIGHT * 2);
  const spread = rect.width * SHADOW_SPREAD;
  return {
    kind: "shadow",
    rect: {
      x: rect.x - spread,
      y: rect.y + rect.height - height / 2,
      width: rect.width + 2 * spread,
      height,
    },
  };
}

/**
 * A rail's feet are wider than its box. A foot that would leave [0, `canvasWidth`] at the canvas's
 * left or right edge keeps its width and is moved inward; the post stays. A foot inside is
 * untouched.
 */
function railOps(
  rect: Rect,
  ink: Ink,
  paint: Paint,
  canvasWidth: number,
): DrawOp[] {
  const tube = part(0.3 * ink.em);
  const foot = 4 * tube;
  const floor = rect.y + rect.height;
  const post = (left: number): DrawOp[] => {
    const footLeft = Math.max(
      Math.min(left - (foot - tube) / 2, canvasWidth - foot),
      0,
    );
    return [
      plain(
        { x: left, y: rect.y, width: tube, height: rect.height - tube },
        paint.fill,
        tube / 2,
        paint.edge,
      ),
      plain(
        {
          x: footLeft,
          y: floor - tube,
          width: foot,
          height: tube,
        },
        paint.fill,
        tube / 2,
        paint.edge,
      ),
    ];
  };
  return [
    plain({ ...rect, height: tube }, paint.fill, tube / 2, paint.edge),
    ...post(rect.x),
    ...post(rect.x + rect.width - tube),
  ];
}

function tableOps(rect: Rect, paint: Paint): DrawOp[] {
  const top = rect.y + TABLE_BODY_FROM * rect.height;
  const slab = part(0.04 * rect.height);
  const panel = part(0.05 * rect.width);
  const inset = 0.06 * rect.width;
  const under = top + slab;
  const panelAt = (x: number): DrawOp =>
    plain(
      { x, y: under, width: panel, height: rect.y + rect.height - under },
      paint.fill,
      0,
      paint.edge,
    );
  return [
    plain(
      { x: rect.x, y: top, width: rect.width, height: slab },
      paint.fill,
      0,
      paint.edge,
    ),
    panelAt(rect.x + inset),
    panelAt(rect.x + rect.width - inset - panel),
  ];
}

/**
 * The boards of a shelf. A shelf that stands in front of the wall is a piece of furniture of its
 * own: two upright side panels over the whole height, down to the floor, with the boards between
 * them. A shelf on the wall is the boards alone.
 */
function shelfOps(rect: Rect, paint: Paint, free: boolean): DrawOp[] {
  const board = part(0.02 * rect.height);
  const panel = free ? part(0.05 * rect.width) : 0;
  const boards = Array.from({ length: SHELF_ROWS }, (_, row) =>
    plain(
      {
        x: rect.x + panel,
        y: rect.y + ((row + 1) / SHELF_ROWS) * rect.height - board,
        width: rect.width - 2 * panel,
        height: board,
      },
      paint.fill,
      0,
      paint.edge,
    ),
  );
  const side = (x: number): DrawOp =>
    plain(
      { x, y: rect.y, width: panel, height: rect.height },
      paint.fill,
      0,
      paint.edge,
    );
  return free
    ? [...boards, side(rect.x), side(rect.x + rect.width - panel)]
    : boards;
}

function cabinetOps(rect: Rect, ink: Ink): DrawOp[] {
  const gap = part(0.15 * ink.em);
  return [
    plain(rect, WHITE, 0, edge),
    plain(
      {
        x: rect.x + (rect.width - gap) / 2,
        y: rect.y,
        width: gap,
        height: rect.height,
      },
      METAL,
    ),
  ];
}

function mannequinOps(rect: Rect, figure: Figure): DrawOp[] {
  const base = part(BASE.height * rect.height);
  return [
    {
      kind: "path",
      rect,
      view: FIGURE_VIEW,
      d: FIGURE_PATHS[figure],
      fill: FIGURE,
      edge: { color: FIGURE_EDGE, width: FIGURE_LINE },
    },
    plain(
      {
        x: rect.x + BASE.left * rect.width,
        y: rect.y + rect.height - base,
        width: BASE.width * rect.width,
        height: base,
      },
      METAL,
      base / 3,
    ),
  ];
}

/**
 * A plain, real-looking body for furniture that is not in the photo, in fixed materials: the rail
 * as tubes with feet, the table as a white slab on two side panels, the shelf as three floating
 * boards (between two side panels when it stands in front of the wall), the cabinet as a closed
 * white body with a door gap, the mannequin as a full figure on a dark base plate, each with a
 * soft shadow on the floor under it. `rect` is the fixture's box.
 * A rail, table or shelf with a finish paints its own parts in the finish's swatch (`ownPaint`);
 * hangers, shadows and goods stay. `canvasWidth` is the width of the canvas the body is drawn on;
 * a rail's feet stay inside it. Without it, nothing is cut.
 */
export function bodyOps(
  fixture: Fixture,
  rect: Rect,
  ink: Ink,
  canvasWidth: number = Number.POSITIVE_INFINITY,
): DrawOp[] {
  switch (fixture.type) {
    case "rail":
      return [
        shadow(rect),
        ...railOps(rect, ink, ownPaint(fixture, RAIL_PAINT), canvasWidth),
      ];
    case "table":
      return [shadow(rect), ...tableOps(rect, ownPaint(fixture, BOARD_PAINT))];
    case "shelf":
      return [
        shadow(rect),
        ...shelfOps(
          rect,
          ownPaint(fixture, BOARD_PAINT),
          fixture.depth === "front",
        ),
      ];
    case "cabinet":
      return [shadow(rect), ...cabinetOps(rect, ink)];
    case "mannequin":
      return [
        shadow(rect),
        ...mannequinOps(rect, ink.figure ?? DEFAULT_FIGURE),
      ];
  }
}
