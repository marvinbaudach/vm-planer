import { describe, expect, it } from "vitest";
import {
  MIN_REGION_SIZE,
  RegionSchema,
  moveCorner,
  regionFromPoints,
  type Corner,
  type Region,
} from "../src/index.ts";

const FRAME: Region = { x: 0.2, y: 0.3, width: 0.4, height: 0.3 };
const CORNERS: readonly Corner[] = ["nw", "ne", "sw", "se"];

const parses = (region: Region | null): boolean =>
  region !== null && RegionSchema.safeParse(region).success;

describe("regionFromPoints", () => {
  const expected = { x: 0.2, y: 0.3, width: 0.4, height: 0.3 };
  const p = (x: number, y: number) => ({ x, y });

  it("gives the same region for the four drag directions", () => {
    const nw = p(0.2, 0.3);
    const ne = p(0.6, 0.3);
    const sw = p(0.2, 0.6);
    const se = p(0.6, 0.6);
    for (const [a, b] of [
      [nw, se],
      [se, nw],
      [ne, sw],
      [sw, ne],
    ] as const) {
      const region = regionFromPoints(a, b);
      expect(region).not.toBeNull();
      expect(region?.x).toBeCloseTo(expected.x);
      expect(region?.y).toBeCloseTo(expected.y);
      expect(region?.width).toBeCloseTo(expected.width);
      expect(region?.height).toBeCloseTo(expected.height);
      expect(parses(region)).toBe(true);
    }
  });

  it("clamps both points into the photo at every border", () => {
    expect(regionFromPoints(p(-1, 0.2), p(0.5, 0.6))).toMatchObject({ x: 0 });
    expect(regionFromPoints(p(0.5, 0.6), p(2, 0.2))).toMatchObject({
      x: 0.5,
      width: 0.5,
    });
    expect(regionFromPoints(p(0.2, -3), p(0.6, 0.5))).toMatchObject({ y: 0 });
    expect(regionFromPoints(p(0.2, 0.5), p(0.6, 9))).toMatchObject({
      y: 0.5,
      height: 0.5,
    });
    for (const region of [
      regionFromPoints(p(-1, -1), p(2, 2)),
      regionFromPoints(p(2, 2), p(-1, -1)),
    ]) {
      expect(region).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    }
  });

  it("gives null for a tiny drag in either direction", () => {
    expect(regionFromPoints(p(0.2, 0.2), p(0.21, 0.21))).toBeNull();
    expect(regionFromPoints(p(0.2, 0.2), p(0.8, 0.22))).toBeNull();
    expect(regionFromPoints(p(0.2, 0.2), p(0.22, 0.8))).toBeNull();
    expect(regionFromPoints(p(0.5, 0.5), p(0.5, 0.5))).toBeNull();
  });

  it("gives null when a drag outside the photo leaves too little inside", () => {
    expect(regionFromPoints(p(0.99, 0.2), p(3, 0.8))).toBeNull();
  });

  it("accepts a frame of exactly the minimum", () => {
    const region = regionFromPoints(p(0.25, 0.25), p(0.5, 0.5));
    expect(region).not.toBeNull();
    expect(MIN_REGION_SIZE).toBe(0.05);
    expect(parses(regionFromPoints(p(0, 0), p(0.05, 0.05)))).toBe(true);
  });

  it("gives null for a point that is not a number", () => {
    expect(regionFromPoints(p(Number.NaN, 0.2), p(0.5, 0.6))).toBeNull();
    expect(
      regionFromPoints(p(0.1, 0.2), p(0.5, Number.POSITIVE_INFINITY)),
    ).toBeNull();
  });
});

describe("moveCorner", () => {
  it.each([
    ["nw", { x: 0.1, y: 0.2 }, { x: 0.1, y: 0.2, width: 0.5, height: 0.4 }],
    ["ne", { x: 0.8, y: 0.2 }, { x: 0.2, y: 0.2, width: 0.6, height: 0.4 }],
    ["sw", { x: 0.1, y: 0.8 }, { x: 0.1, y: 0.3, width: 0.5, height: 0.5 }],
    ["se", { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.3, width: 0.6, height: 0.5 }],
  ] as const)(
    "moves the %s corner and keeps the opposite one",
    (corner, point, want) => {
      const moved = moveCorner(FRAME, corner, point);
      expect(moved.x).toBeCloseTo(want.x);
      expect(moved.y).toBeCloseTo(want.y);
      expect(moved.width).toBeCloseTo(want.width);
      expect(moved.height).toBeCloseTo(want.height);
      expect(parses(moved)).toBe(true);
    },
  );

  it("clamps a corner dragged outside the photo", () => {
    expect(moveCorner(FRAME, "nw", { x: -2, y: -2 })).toMatchObject({
      x: 0,
      y: 0,
    });
    const se = moveCorner(FRAME, "se", { x: 5, y: 5 });
    expect(se.x + se.width).toBeCloseTo(1);
    expect(se.y + se.height).toBeCloseTo(1);
    expect(parses(se)).toBe(true);
  });

  it.each(CORNERS)(
    "never flips or falls below the minimum when the %s corner crosses the opposite one",
    (corner) => {
      for (const point of [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 0.4, y: 0.45 },
      ]) {
        const moved = moveCorner(FRAME, corner, point);
        expect(moved.width).toBeGreaterThanOrEqual(MIN_REGION_SIZE - 1e-12);
        expect(moved.height).toBeGreaterThanOrEqual(MIN_REGION_SIZE - 1e-12);
        expect(parses(moved)).toBe(true);
      }
    },
  );

  it("stops at the minimum against the opposite corner", () => {
    const nw = moveCorner(FRAME, "nw", { x: 0.9, y: 0.9 });
    expect(nw.x + nw.width).toBeCloseTo(0.6);
    expect(nw.width).toBeCloseTo(MIN_REGION_SIZE);
    expect(nw.height).toBeCloseTo(MIN_REGION_SIZE);
    const se = moveCorner(FRAME, "se", { x: 0, y: 0 });
    expect(se.x).toBe(0.2);
    expect(se.width).toBeCloseTo(MIN_REGION_SIZE);
    expect(se.height).toBeCloseTo(MIN_REGION_SIZE);
  });

  it("returns the same region for a point that is not a number", () => {
    expect(moveCorner(FRAME, "se", { x: Number.NaN, y: 0.5 })).toBe(FRAME);
  });
});
