import {
  FINISH_SWATCH,
  FIXTURE_KINDS,
  createFixture,
  setDepth,
  setFinish,
  type Fixture,
  type FixtureType,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { bodyOps } from "../../src/wall/step3/sketch-bodies.ts";
import {
  METAL,
  WHITE,
  WHITE_EDGE,
  darker,
  type DrawOp,
  type Ink,
  type Rect,
} from "../../src/wall/step3/sketch-ops.ts";

const RECT: Rect = { x: 100, y: 50, width: 300, height: 400 };
const INK: Ink = { em: 10, products: new Map() };

const added = (type: FixtureType): Fixture =>
  createFixture({ id: type, type, origin: "added", x: 0.1, width: 0.3 });
const finished = (type: FixtureType): Fixture =>
  setFinish(added(type), "brass");

type Box = Extract<DrawOp, { kind: "box" }>;
const boxes = (ops: readonly DrawOp[]): Box[] =>
  ops.filter((op) => op.kind === "box");

describe("darker", () => {
  it("scales every channel down and keeps the format", () => {
    expect(darker("#ffffff")).toBe("#c7c7c7");
    expect(darker("#000000")).toBe("#000000");
    expect(darker("#b8964f")).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("bodyOps without a finish", () => {
  it("keeps the rail's ops of today", () => {
    expect(bodyOps(added("rail"), RECT, INK)).toMatchInlineSnapshot(`
  [
    {
      "kind": "shadow",
      "rect": {
        "height": 32,
        "width": 330,
        "x": 85,
        "y": 434,
      },
    },
    {
      "edge": null,
      "fill": "#1d1c1b",
      "kind": "box",
      "radius": 1.5,
      "rect": {
        "height": 3,
        "width": 300,
        "x": 100,
        "y": 50,
      },
    },
    {
      "edge": null,
      "fill": "#1d1c1b",
      "kind": "box",
      "radius": 1.5,
      "rect": {
        "height": 397,
        "width": 3,
        "x": 100,
        "y": 50,
      },
    },
    {
      "edge": null,
      "fill": "#1d1c1b",
      "kind": "box",
      "radius": 1.5,
      "rect": {
        "height": 3,
        "width": 12,
        "x": 95.5,
        "y": 447,
      },
    },
    {
      "edge": null,
      "fill": "#1d1c1b",
      "kind": "box",
      "radius": 1.5,
      "rect": {
        "height": 397,
        "width": 3,
        "x": 397,
        "y": 50,
      },
    },
    {
      "edge": null,
      "fill": "#1d1c1b",
      "kind": "box",
      "radius": 1.5,
      "rect": {
        "height": 3,
        "width": 12,
        "x": 392.5,
        "y": 447,
      },
    },
  ]
`);
  });

  it("keeps the table's ops of today", () => {
    expect(bodyOps(added("table"), RECT, INK)).toMatchInlineSnapshot(`
  [
    {
      "kind": "shadow",
      "rect": {
        "height": 32,
        "width": 330,
        "x": 85,
        "y": 434,
      },
    },
    {
      "edge": {
        "color": "#d8d3c9",
        "width": 1,
      },
      "fill": "#f1eee8",
      "kind": "box",
      "radius": 0,
      "rect": {
        "height": 16,
        "width": 300,
        "x": 100,
        "y": 238,
      },
    },
    {
      "edge": {
        "color": "#d8d3c9",
        "width": 1,
      },
      "fill": "#f1eee8",
      "kind": "box",
      "radius": 0,
      "rect": {
        "height": 196,
        "width": 15,
        "x": 118,
        "y": 254,
      },
    },
    {
      "edge": {
        "color": "#d8d3c9",
        "width": 1,
      },
      "fill": "#f1eee8",
      "kind": "box",
      "radius": 0,
      "rect": {
        "height": 196,
        "width": 15,
        "x": 367,
        "y": 254,
      },
    },
  ]
`);
  });

  it("keeps the shelf's ops of today", () => {
    expect(bodyOps(added("shelf"), RECT, INK)).toMatchInlineSnapshot(`
  [
    {
      "kind": "shadow",
      "rect": {
        "height": 32,
        "width": 330,
        "x": 85,
        "y": 434,
      },
    },
    {
      "edge": {
        "color": "#d8d3c9",
        "width": 1,
      },
      "fill": "#f1eee8",
      "kind": "box",
      "radius": 0,
      "rect": {
        "height": 8,
        "width": 300,
        "x": 100,
        "y": 175.33333333333331,
      },
    },
    {
      "edge": {
        "color": "#d8d3c9",
        "width": 1,
      },
      "fill": "#f1eee8",
      "kind": "box",
      "radius": 0,
      "rect": {
        "height": 8,
        "width": 300,
        "x": 100,
        "y": 308.66666666666663,
      },
    },
    {
      "edge": {
        "color": "#d8d3c9",
        "width": 1,
      },
      "fill": "#f1eee8",
      "kind": "box",
      "radius": 0,
      "rect": {
        "height": 8,
        "width": 300,
        "x": 100,
        "y": 442,
      },
    },
  ]
`);
  });

  it("gives a shelf in front of the wall two side panels over the whole box and boards between them", () => {
    const free = setDepth(added("shelf"), "front");
    const ops = bodyOps(free, RECT, INK);
    expect(ops.filter((op) => op.kind === "shadow")).toHaveLength(1);
    const parts = boxes(ops);
    const panels = parts.filter((box) => box.rect.height === RECT.height);
    const boards = parts.filter((box) => box.rect.height !== RECT.height);
    expect(panels).toHaveLength(2);
    const panelWidth = panels[0]?.rect.width ?? 0;
    expect(panelWidth).toBeCloseTo(0.05 * RECT.width, 6);
    for (const panel of panels) {
      expect(panel.rect.y).toBe(RECT.y);
      expect(panel.rect.width).toBe(panelWidth);
    }
    expect(panels.map((panel) => panel.rect.x).sort((a, b) => a - b)).toEqual([
      RECT.x,
      RECT.x + RECT.width - panelWidth,
    ]);
    expect(boards).toHaveLength(FIXTURE_KINDS.shelf.rows);
    for (const board of boards) {
      expect(board.rect.x).toBeCloseTo(RECT.x + panelWidth, 6);
      expect(board.rect.width).toBeCloseTo(RECT.width - 2 * panelWidth, 6);
    }
    const lowest = boards[boards.length - 1];
    expect((lowest?.rect.y ?? 0) + (lowest?.rect.height ?? 0)).toBeCloseTo(
      RECT.y + RECT.height,
      6,
    );
  });

  it("paints the panels of a finished shelf in front like its boards", () => {
    const free = setDepth(finished("shelf"), "front");
    const fills = new Set(boxes(bodyOps(free, RECT, INK)).map((b) => b.fill));
    expect(fills).toEqual(new Set([FINISH_SWATCH.brass]));
  });

  it("draws a shelf on the wall as the boards alone, without side panels", () => {
    const ops = bodyOps(setDepth(added("shelf"), "wall"), RECT, INK);
    expect(ops.filter((op) => op.kind === "shadow")).toHaveLength(1);
    const parts = boxes(ops);
    expect(parts).toHaveLength(FIXTURE_KINDS.shelf.rows);
    for (const board of parts) {
      expect(board.rect.x).toBe(RECT.x);
      expect(board.rect.width).toBe(RECT.width);
      expect(board.rect.height).toBeLessThan(RECT.height);
    }
  });

  it("paints the rail in metal without an edge, the table and shelf in white with one", () => {
    const tubes = boxes(bodyOps(added("rail"), RECT, INK));
    expect(tubes.length).toBeGreaterThan(0);
    for (const tube of tubes) {
      expect(tube.fill).toBe(METAL);
      expect(tube.edge).toBeNull();
    }
    for (const type of ["table", "shelf"] as const) {
      for (const box of boxes(bodyOps(added(type), RECT, INK))) {
        expect(box.fill).toBe(WHITE);
        expect(box.edge?.color).toBe(WHITE_EDGE);
      }
    }
  });
});

describe("bodyOps with a finish", () => {
  it.each(["rail", "table", "shelf"] as const)(
    "paints every part of the %s in the swatch, edged a shade darker",
    (type) => {
      const swatch = FINISH_SWATCH.brass;
      const parts = boxes(bodyOps(finished(type), RECT, INK));
      expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) {
        expect(part.fill).toBe(swatch);
        expect(part.edge?.color).toBe(darker(swatch));
      }
    },
  );

  it.each(["rail", "table", "shelf"] as const)(
    "keeps the %s's shadow and every rectangle",
    (type) => {
      const today = bodyOps(added(type), RECT, INK);
      const now = bodyOps(finished(type), RECT, INK);
      expect(now.map((op) => [op.kind, op.rect])).toEqual(
        today.map((op) => [op.kind, op.rect]),
      );
      expect(now.filter((op) => op.kind === "shadow")).toEqual(
        today.filter((op) => op.kind === "shadow"),
      );
    },
  );

  it("gives a white and a chrome body an outline darker than the fill", () => {
    for (const finish of ["white", "chrome"] as const) {
      const part = boxes(
        bodyOps(setFinish(added("table"), finish), RECT, INK),
      )[0];
      expect(part?.edge?.color).not.toBe(part?.fill);
    }
  });

  it("does not paint a mannequin or a cabinet in a finish", () => {
    for (const type of ["mannequin", "cabinet"] as const) {
      const fixture: Fixture = { ...added(type), finish: "oak" };
      expect(bodyOps(fixture, RECT, INK)).toEqual(
        bodyOps(added(type), RECT, INK),
      );
    }
  });
});
