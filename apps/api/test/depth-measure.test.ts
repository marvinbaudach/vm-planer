import { describe, expect, it } from "vitest";
import {
  depthMargin,
  measureDepth,
  percentile,
  scaleNearness,
  type NearnessMap,
} from "../src/depth/measure.ts";

const SIZE = 100;
const FULL = { x: 0, y: 0, width: 1, height: 1 };

/** A 100 x 100 nearness map; `at` gets each cell's centre as photo fractions. */
function mapOf(at: (x: number, y: number) => number): NearnessMap {
  const data = new Float32Array(SIZE * SIZE);
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      data[row * SIZE + col] = at((col + 0.5) / SIZE, (row + 0.5) / SIZE);
    }
  }
  return { data, width: SIZE, height: SIZE };
}

const inBlock = (
  x: number,
  y: number,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
): boolean => x >= x0 && x < x1 && y >= y0 && y < y1;

describe("percentile", () => {
  it.each([
    [[1, 2, 3, 4, 5], 0, 1],
    [[1, 2, 3, 4, 5], 25, 2],
    [[1, 2, 3, 4, 5], 50, 3],
    [[1, 2, 3, 4, 5], 100, 5],
    [[4, 1, 3, 2], 75, 3.25],
    [[4, 1, 3, 2], 10, 1.3],
    [[7], 75, 7],
  ])("of %j at %d is %d (numpy's linear rule)", (values, p, expected) => {
    expect(percentile(values, p)).toBeCloseTo(expected, 10);
  });

  it("sorts numerically and leaves its input alone", () => {
    const values = [10, 9, 100, 1];
    expect(percentile(values, 100)).toBe(100);
    expect(values).toEqual([10, 9, 100, 1]);
  });

  it("is NaN for no values", () => {
    expect(percentile([], 50)).toBeNaN();
  });
});

describe("scaleNearness", () => {
  it("scales the raw values to 0..1 over the whole map", () => {
    const map = scaleNearness(Float32Array.of(2, 4, 6, 10), 2, 2);
    expect(Array.from(map.data)).toEqual([0, 0.25, 0.5, 1]);
    expect([map.width, map.height]).toEqual([2, 2]);
  });

  it("turns a flat map into zeros", () => {
    expect(
      Array.from(scaleNearness(Float32Array.of(3, 3, 3), 3, 1).data),
    ).toEqual([0, 0, 0]);
  });
});

describe("measureDepth", () => {
  const block = [0.4, 0.4, 0.6, 0.7] as const;
  const box = { x: 0.4, y: 0.4, width: 0.2, height: 0.3 };

  it("calls a near block on a slanted wall front", () => {
    // The wall's nearness rises from 0 on the left to 0.5 on the right (a slanted photo).
    const map = mapOf((x, y) => 0.5 * x + (inBlock(x, y, block) ? 0.5 : 0));
    expect(measureDepth(map, FULL, box)).toBe("front");
  });

  it("calls a slab barely in front of the wall wall", () => {
    const map = mapOf((x, y) => (inBlock(x, y, block) ? 0.15 : 0));
    expect(depthMargin(map, FULL, box)).toBeCloseTo(0.15, 5);
    expect(measureDepth(map, FULL, box)).toBe("wall");
  });

  it("is not fooled by the slant alone: the wall reference is per column", () => {
    const map = mapOf((x) => 0.8 * x);
    // A box at the near end of the slanted wall; against the whole region's far end it would be +0.7.
    const right = { x: 0.8, y: 0.2, width: 0.2, height: 0.5 };
    expect(measureDepth(map, FULL, right)).toBe("wall");
    expect(measureDepth(map, FULL, { ...right, x: 0 })).toBe("wall");
  });

  it("puts the threshold at 0.3: below it wall, above it front", () => {
    const at = (margin: number) =>
      mapOf((x, y) => (inBlock(x, y, block) ? margin : 0));
    expect(measureDepth(at(0.29), FULL, box)).toBe("wall");
    expect(measureDepth(at(0.31), FULL, box)).toBe("front");
  });

  it("maps the box from fractions of the region into fractions of the photo", () => {
    const region = { x: 0.5, y: 0.5, width: 0.5, height: 0.5 };
    // Near only in the photo's bottom-right quarter of the region.
    const map = mapOf((x, y) => (inBlock(x, y, [0.75, 0.75, 1, 1]) ? 1 : 0));
    const bottomRight = { x: 0.5, y: 0.5, width: 0.5, height: 0.5 };
    const topLeft = { x: 0, y: 0, width: 0.5, height: 0.5 };
    expect(measureDepth(map, region, bottomRight)).toBe("front");
    expect(measureDepth(map, region, topLeft)).toBe("wall");
  });

  it("takes the wall over the region's full height, not only the box's rows", () => {
    // Everything is half near except the top fifth, which is far: that strip is the wall reference.
    const map = mapOf((_x, y) => (y < 0.2 ? 0 : 0.5));
    const lower = { x: 0.2, y: 0.4, width: 0.3, height: 0.3 };
    expect(depthMargin(map, FULL, lower)).toBeCloseTo(0.5, 5);
    expect(measureDepth(map, FULL, lower)).toBe("front");
  });

  it("gives no depth for a box outside the region's columns", () => {
    const region = { x: 0.2, y: 0, width: 0.5, height: 1 };
    const map = mapOf(() => 0.5);
    expect(
      measureDepth(map, region, { x: 1.2, y: 0.2, width: 0.1, height: 0.3 }),
    ).toBeUndefined();
    expect(
      measureDepth(map, region, { x: -0.5, y: 0.2, width: 0.2, height: 0.3 }),
    ).toBeUndefined();
  });

  it("shares one wall reference per column range and gives the same margins as without the cache", () => {
    const map = mapOf((x, y) => 0.3 * x + (inBlock(x, y, block) ? 0.4 : 0));
    const lower = { ...box, y: 0.6, height: 0.2 };
    const other = { x: 0.1, y: 0.2, width: 0.2, height: 0.3 };
    const cache = new Map<string, number>();
    const boxes = [box, lower, other];
    const cached = boxes.map((one) => depthMargin(map, FULL, one, cache));
    expect(cached).toEqual(boxes.map((one) => depthMargin(map, FULL, one)));
    expect(cache.size).toBe(2);
  });

  it("gives a box thinner than one cell that cell", () => {
    const map = mapOf((x, y) => (inBlock(x, y, [0.4, 0.4, 0.5, 0.5]) ? 1 : 0));
    const sliver = { x: 0.42, y: 0.42, width: 0.001, height: 0.001 };
    expect(depthMargin(map, FULL, sliver)).toBeCloseTo(1, 5);
  });
});
