import { describe, expect, it } from "vitest";
import {
  MIN_REGION_SIZE,
  RegionSchema,
  frameShape,
  insertShapePoint,
  insideShape,
  moveShapePoint,
  removeShapePoint,
  sameShape,
  shapeOf,
  type Region,
} from "../src/index.ts";
import { deepFreeze } from "./builders.ts";

const BOX: Region = deepFreeze({ x: 0.2, y: 0.1, width: 0.4, height: 0.5 });

/** An L: the lower left of the box is cut out. */
const L_SHAPE: Region = deepFreeze({
  x: 0.2,
  y: 0.1,
  width: 0.4,
  height: 0.5,
  shape: [
    [0.2, 0.1],
    [0.6, 0.1],
    [0.6, 0.6],
    [0.4, 0.6],
    [0.4, 0.4],
    [0.2, 0.4],
  ],
});

/** A convex ring of `count` points around the photo's middle, as a region. */
const circle = (count: number): Region => {
  const shape = Array.from({ length: count }, (_, i): [number, number] => {
    const angle = (2 * Math.PI * i) / count;
    return [0.5 + 0.4 * Math.cos(angle), 0.5 + 0.4 * Math.sin(angle)];
  });
  const xs = shape.map(([x]) => x);
  const ys = shape.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
    shape,
  };
};

const valid = (region: Region | null): boolean =>
  region !== null && RegionSchema.safeParse(region).success;

describe("shapeOf", () => {
  it("is the box's corners clockwise from the top left for a rectangle", () => {
    expect(shapeOf(BOX)).toEqual([
      [0.2, 0.1],
      [0.6000000000000001, 0.1],
      [0.6000000000000001, 0.6],
      [0.2, 0.6],
    ]);
  });

  it("is the stored shape otherwise", () => {
    expect(shapeOf(L_SHAPE)).toBe(L_SHAPE.shape);
  });
});

describe("frameShape", () => {
  it("is undefined for a rectangle", () => {
    expect(frameShape(BOX)).toBeUndefined();
  });

  it("gives the points in fractions of the box", () => {
    const points = frameShape(L_SHAPE) ?? [];
    expect(points).toHaveLength(6);
    expect(points[0]).toEqual([0, 0]);
    expect(points[3]?.[0]).toBeCloseTo(0.5);
    expect(points[3]?.[1]).toBeCloseTo(1);
    expect(points[4]?.[1]).toBeCloseTo(0.6);
  });
});

describe("insideShape", () => {
  const square = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ] as const;
  const concave = frameShape(L_SHAPE) ?? [];

  it("tells inside from outside", () => {
    expect(insideShape(square, { x: 0.5, y: 0.5 })).toBe(true);
    expect(insideShape(square, { x: 1.5, y: 0.5 })).toBe(false);
  });

  it("respects a concave cut-out", () => {
    expect(insideShape(concave, { x: 0.75, y: 0.8 })).toBe(true);
    expect(insideShape(concave, { x: 0.25, y: 0.8 })).toBe(false);
    expect(insideShape(concave, { x: 0.25, y: 0.2 })).toBe(true);
  });
});

describe("sameShape", () => {
  it("compares the points", () => {
    expect(sameShape(BOX, { ...BOX })).toBe(true);
    expect(sameShape(L_SHAPE, { ...L_SHAPE })).toBe(true);
    expect(sameShape(BOX, L_SHAPE)).toBe(false);
    expect(
      sameShape(L_SHAPE, { ...L_SHAPE, shape: L_SHAPE.shape?.slice(1) }),
    ).toBe(false);
    expect(
      sameShape(L_SHAPE, {
        ...L_SHAPE,
        shape: L_SHAPE.shape?.map(([x, y]) => [x, y + 0.001]),
      }),
    ).toBe(false);
  });
});

describe("insertShapePoint", () => {
  it("turns a rectangle into a five point shape and grows the box", () => {
    const next = insertShapePoint(BOX, 0, { x: 0.4, y: 0.02 });
    expect(next?.shape).toHaveLength(5);
    expect(next?.shape?.[1]).toEqual([0.4, 0.02]);
    expect(next).toMatchObject({ x: 0.2, y: 0.02 });
    expect(next?.height).toBeCloseTo(0.58);
    expect(valid(next)).toBe(true);
  });

  it("puts the point after the edge's first point in a shape", () => {
    const next = insertShapePoint(L_SHAPE, 3, { x: 0.45, y: 0.5 });
    expect(next?.shape?.[4]).toEqual([0.45, 0.5]);
    expect(next?.shape).toHaveLength(7);
  });

  it("clamps the point into the photo", () => {
    const next = insertShapePoint(BOX, 1, { x: 1.4, y: 0.3 });
    expect(next?.shape?.[2]).toEqual([1, 0.3]);
  });

  it("refuses a point that is not a number and a bad edge", () => {
    expect(insertShapePoint(BOX, 0, { x: Number.NaN, y: 0.2 })).toBeNull();
    expect(insertShapePoint(BOX, 4, { x: 0.4, y: 0.05 })).toBeNull();
    expect(insertShapePoint(BOX, -1, { x: 0.4, y: 0.05 })).toBeNull();
  });

  it("allows a sixteenth point and refuses a seventeenth", () => {
    const fifteen = insertShapePoint(circle(15), 0, { x: 0.93, y: 0.6 });
    expect(fifteen?.shape).toHaveLength(16);
    expect(insertShapePoint(circle(16), 0, { x: 0.93, y: 0.6 })).toBeNull();
  });
});

describe("moveShapePoint", () => {
  it("moves a point and recomputes the box", () => {
    const next = moveShapePoint(L_SHAPE, 3, { x: 0.5, y: 0.7 });
    expect(next?.shape?.[3]).toEqual([0.5, 0.7]);
    expect(next?.height).toBeCloseTo(0.6);
    expect(valid(next)).toBe(true);
  });

  it("turns a rectangle's corner into a shape", () => {
    const next = moveShapePoint(BOX, 2, { x: 0.5, y: 0.5 });
    expect(next?.shape).toHaveLength(4);
    expect(valid(next)).toBe(true);
  });

  it("clamps the point into the photo", () => {
    const next = moveShapePoint(L_SHAPE, 1, { x: 3, y: -2 });
    expect(next?.shape?.[1]).toEqual([1, 0]);
  });

  it("refuses a point that is not a number and an index out of range", () => {
    expect(moveShapePoint(L_SHAPE, 1, { x: 0.5, y: Number.NaN })).toBeNull();
    expect(moveShapePoint(L_SHAPE, 6, { x: 0.5, y: 0.5 })).toBeNull();
    expect(moveShapePoint(L_SHAPE, 1.5, { x: 0.5, y: 0.5 })).toBeNull();
  });

  it("refuses an edge that would cross another", () => {
    // pulls the point (0.4, 0.4) across the top edge
    expect(moveShapePoint(L_SHAPE, 4, { x: 0.45, y: 0.05 })).toBeNull();
    // a bow tie
    expect(moveShapePoint(BOX, 0, { x: 0.6, y: 0.6 })).toBeNull();
  });

  it("refuses an edge that touches another", () => {
    expect(moveShapePoint(L_SHAPE, 4, { x: 0.3, y: 0.1 })).toBeNull();
  });

  it("refuses a box side under the minimum", () => {
    const flat: Region = {
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.3,
      shape: [
        [0.2, 0.1],
        [0.6, 0.1],
        [0.4, 0.4],
      ],
    };
    expect(valid(flat)).toBe(true);
    expect(
      moveShapePoint(flat, 2, { x: 0.4, y: 0.1 + MIN_REGION_SIZE / 2 }),
    ).toBeNull();
  });

  it("refuses an area under the minimum squared", () => {
    const sliver: Region = {
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.06,
      shape: [
        [0.2, 0.1],
        [0.2, 0.16],
        [0.6, 0.16],
      ],
    };
    expect(valid(sliver)).toBe(true);
    expect(moveShapePoint(sliver, 1, { x: 0.2, y: 0.105 })).toBeNull();
  });

  it("gives a region without shape when the four corners are the result", () => {
    const next = moveShapePoint(
      {
        ...BOX,
        shape: [
          [0.2, 0.1],
          [0.6, 0.1],
          [0.5, 0.6],
          [0.2, 0.6],
        ],
      },
      2,
      { x: 0.6, y: 0.6 },
    );
    expect(next).toMatchObject({ x: 0.2, y: 0.1 });
    expect(next?.width).toBeCloseTo(0.4);
    expect(next?.height).toBeCloseTo(0.5);
    expect(next).not.toHaveProperty("shape");
  });

  it("never mutates its input", () => {
    moveShapePoint(L_SHAPE, 3, { x: 0.5, y: 0.7 });
    expect(L_SHAPE.shape?.[3]).toEqual([0.4, 0.6]);
  });
});

describe("removeShapePoint", () => {
  it("removes a point", () => {
    const next = removeShapePoint(L_SHAPE, 4);
    expect(next?.shape).toHaveLength(5);
    expect(valid(next)).toBe(true);
  });

  it("returns a region without shape when the box's four corners are left", () => {
    const bulged: Region = {
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.5,
      shape: [
        [0.2, 0.1],
        [0.4, 0.3],
        [0.6, 0.1],
        [0.6, 0.6],
        [0.2, 0.6],
      ],
    };
    expect(valid(bulged)).toBe(true);
    const next = removeShapePoint(bulged, 1);
    expect(next).toMatchObject({ x: 0.2, y: 0.1 });
    expect(next?.width).toBeCloseTo(0.4);
    expect(next?.height).toBeCloseTo(0.5);
    expect(next).not.toHaveProperty("shape");
  });

  it("refuses to go below three points", () => {
    const triangle: Region = {
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.5,
      shape: [
        [0.2, 0.1],
        [0.6, 0.35],
        [0.2, 0.6],
      ],
    };
    expect(removeShapePoint(triangle, 0)).toBeNull();
  });

  it("refuses a removal that makes an edge cross another", () => {
    // removing point 2 joins (0.6, 0.1) to (0.2, 0.3), across the edge (0.3, 0.2)-(0.3, 0.6)
    const comb: Region = {
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.5,
      shape: [
        [0.2, 0.1],
        [0.6, 0.1],
        [0.3, 0.4],
        [0.6, 0.6],
        [0.2, 0.6],
      ],
    };
    expect(valid(comb)).toBe(true);
    expect(removeShapePoint(comb, 99)).toBeNull();
    expect(removeShapePoint(comb, 2)).not.toBeNull();
  });
});
