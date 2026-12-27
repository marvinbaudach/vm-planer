import { describe, expect, it } from "vitest";
import {
  insideWeights,
  outsideWeights,
  type OpenSides,
  type Polygon,
} from "../src/image/shape-weight.ts";

const SIZE = { width: 40, height: 30 };
const CLOSED: OpenSides = {
  left: false,
  top: false,
  right: false,
  bottom: false,
};
const at = (weights: Float32Array, x: number, y: number): number =>
  weights[y * SIZE.width + x] as number;

/** An L: the lower left quarter of a 40 x 30 grid is cut out. */
const L_SHAPE: Polygon = [
  [0, 0],
  [40, 0],
  [40, 30],
  [20, 30],
  [20, 15],
  [0, 15],
];
const WHOLE: Polygon = [
  [0, 0],
  [40, 0],
  [40, 30],
  [0, 30],
];

describe("insideWeights", () => {
  it("is 0 outside the polygon and 1 well inside", () => {
    const weights = insideWeights(SIZE, L_SHAPE, 4, CLOSED);
    expect(at(weights, 5, 25)).toBe(0);
    expect(at(weights, 10, 20)).toBe(0);
    expect(at(weights, 30, 20)).toBe(1);
    expect(at(weights, 10, 5)).toBe(1);
  });

  it("ramps from half a pixel over the feather at the edge", () => {
    const weights = insideWeights(SIZE, L_SHAPE, 4, CLOSED);
    // the column of pixels just right of the cut-out's vertical edge x = 20
    expect(at(weights, 20, 25)).toBeCloseTo(0.5 / 4, 5);
    expect(at(weights, 21, 25)).toBeCloseTo(1.5 / 4, 5);
    expect(at(weights, 24, 25)).toBeCloseTo(1, 5);
  });

  it("measures the distance to the nearest edge, also round a concave corner", () => {
    const weights = insideWeights(SIZE, L_SHAPE, 4, CLOSED);
    // the pixel diagonally off the reflex corner (20, 15) is nearer to it than to either edge
    const expected = Math.hypot(20.5 - 20, 14.5 - 15) / 4;
    expect(at(weights, 20, 14)).toBeCloseTo(expected, 5);
  });

  it("skips edges on an open side", () => {
    const closed = insideWeights(SIZE, WHOLE, 4, CLOSED);
    const open = insideWeights(SIZE, WHOLE, 4, {
      left: true,
      top: false,
      right: true,
      bottom: false,
    });
    expect(at(closed, 0, 15)).toBeCloseTo(0.5 / 4, 5);
    expect(at(open, 0, 15)).toBe(1);
    expect(at(open, 39, 15)).toBe(1);
    expect(at(open, 20, 0)).toBeCloseTo(0.5 / 4, 5);
  });

  it("gives a hard mask for a feather of 0", () => {
    const weights = insideWeights(SIZE, L_SHAPE, 0, CLOSED);
    expect(at(weights, 20, 25)).toBe(1);
    expect(at(weights, 19, 25)).toBe(0);
    expect(at(weights, 0, 0)).toBe(1);
  });

  it("refuses fewer than 3 points", () => {
    expect(() =>
      insideWeights(
        SIZE,
        [
          [0, 0],
          [1, 1],
        ],
        4,
        CLOSED,
      ),
    ).toThrow(RangeError);
  });
});

describe("outsideWeights", () => {
  it("is 1 inside and falls to 0 over the feather outside", () => {
    const weights = outsideWeights(SIZE, L_SHAPE, 4);
    expect(at(weights, 30, 20)).toBe(1);
    expect(at(weights, 19, 25)).toBeCloseTo(1 - 0.5 / 4, 5);
    expect(at(weights, 17, 25)).toBeCloseTo(1 - 2.5 / 4, 5);
    expect(at(weights, 15, 25)).toBe(0);
    expect(at(weights, 2, 28)).toBe(0);
  });

  it("is a hard mask for a feather of 0", () => {
    const weights = outsideWeights(SIZE, L_SHAPE, 0);
    expect(at(weights, 20, 25)).toBe(1);
    expect(at(weights, 19, 25)).toBe(0);
  });
});

describe("speed", () => {
  it("weighs 2048 x 2048 with 16 points in well under half a second", () => {
    const size = { width: 2048, height: 2048 };
    const polygon: Polygon = Array.from({ length: 16 }, (_, i) => {
      const angle = (2 * Math.PI * i) / 16;
      const radius = i % 2 === 0 ? 1000 : 700;
      return [1024 + radius * Math.cos(angle), 1024 + radius * Math.sin(angle)];
    });
    const started = performance.now();
    insideWeights(size, polygon, 48, CLOSED);
    outsideWeights(size, polygon, 48);
    const each = (performance.now() - started) / 2;
    expect(each).toBeLessThan(500);
  });
});
