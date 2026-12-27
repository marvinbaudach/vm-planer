import { describe, expect, it } from "vitest";
import {
  MAX_RING_POINTS,
  MAX_RINGS,
  shapeRings,
  simplifyRing,
  simplifyWithin,
} from "../src/segment/simplify.ts";
import { traceHoles, traceParts } from "../src/segment/trace.ts";
import { maskOf } from "./support/masks.ts";

type Point = readonly [number, number];

/** A staircase approximation of a circle: many tiny corners. */
function circle(radius: number, steps: number): Point[] {
  return Array.from({ length: steps }, (_, index): Point => {
    const angle = (index / steps) * 2 * Math.PI;
    return [
      radius + radius * Math.cos(angle),
      radius + radius * Math.sin(angle),
    ];
  });
}

describe("simplifyRing", () => {
  it("drops points that lie on a straight edge", () => {
    const ring: Point[] = [
      [0, 0],
      [5, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    expect(simplifyRing(ring, 0.5)).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
  });

  it("drops a one-pixel wobble within the tolerance and keeps a larger one", () => {
    const wobble: Point[] = [
      [0, 0],
      [5, 0.5],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    expect(simplifyRing(wobble, 1)).toHaveLength(4);
    const bump: Point[] = [
      [0, 0],
      [5, 3],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    expect(simplifyRing(bump, 1)).toHaveLength(5);
  });

  it("leaves a triangle alone and never changes its input", () => {
    const triangle: Point[] = [
      [0, 0],
      [4, 0],
      [0, 4],
    ];
    expect(simplifyRing(triangle, 10)).toEqual(triangle);
    const ring = circle(50, 120);
    const copy = ring.map((point) => [...point]);
    simplifyRing(ring, 1);
    expect(ring).toEqual(copy);
  });

  it("reduces a fine circle to a few dozen corners", () => {
    const ring = circle(100, 400);
    const simplified = simplifyRing(ring, 1);
    expect(simplified.length).toBeLessThan(ring.length / 4);
    expect(simplified.length).toBeGreaterThan(8);
  });
});

describe("simplifyWithin", () => {
  it("raises the tolerance until the ring fits", () => {
    const ring = circle(300, 2000);
    expect(simplifyRing(ring, 0.05).length).toBeGreaterThan(MAX_RING_POINTS);
    const fitted = simplifyWithin(ring, 0.05, MAX_RING_POINTS);
    expect(fitted.length).toBeLessThanOrEqual(MAX_RING_POINTS);
    expect(fitted.length).toBeGreaterThan(8);
  });
});

describe("shapeRings", () => {
  function shape(rows: readonly string[]) {
    const { mask, width, height } = maskOf(rows);
    return shapeRings(traceParts(mask, width, height), width, height);
  }

  function shapeWithHoles(rows: readonly string[]) {
    const { mask, width, height } = maskOf(rows);
    return shapeRings(
      traceParts(mask, width, height),
      width,
      height,
      traceHoles(mask, width, height),
    );
  }

  it("turns a square into four corners in fractions of the mask", () => {
    expect(
      shape([
        "........",
        "..####..",
        "..####..",
        "..####..",
        "..####..",
        "........",
      ]),
    ).toEqual([
      [
        [0.25, 0.1667],
        [0.75, 0.1667],
        [0.75, 0.8333],
        [0.25, 0.8333],
      ],
    ]);
  });

  it("keeps two real parts", () => {
    // 400 pixels and 40 pixels: the smaller one is 10 % of the larger.
    const rows = Array.from({ length: 20 }, () => `${"#".repeat(20)}.##`);
    expect(shape(rows)).toHaveLength(2);
  });

  it("drops the speck when the largest part is large enough", () => {
    const rows = [
      ...Array.from({ length: 30 }, () => `${"#".repeat(30)}.`),
      `${".".repeat(30)}#`,
    ];
    // 900 pixels against 1: 0.1 %.
    expect(shape(rows)).toHaveLength(1);
  });

  it("keeps at most eight rings, the largest ones", () => {
    // Ten bars, two to eleven pixels wide, five rows high.
    const row = Array.from({ length: 10 }, (_, index) =>
      "#".repeat(index + 2),
    ).join(".");
    const rings = shape(Array.from({ length: 5 }, () => row));
    expect(rings).toHaveLength(MAX_RINGS);
    const widths = rings.map(
      (ring) =>
        Math.max(...ring.map(([x]) => x)) - Math.min(...ring.map(([x]) => x)),
    );
    expect(widths.map((w) => Math.round(w * row.length))).toEqual([
      11, 10, 9, 8, 7, 6, 5, 4,
    ]);
  });

  it("ignores holes unless they are passed", () => {
    expect(shape(["#####", "#...#", "#...#", "#####"])).toHaveLength(1);
  });

  it("gives a frame two rings: the outside and the hole", () => {
    const rings = shapeWithHoles([
      "..........",
      ".########.",
      ".#......#.",
      ".#......#.",
      ".#......#.",
      ".########.",
      "..........",
    ]);
    expect(rings).toEqual([
      [
        [0.1, 0.1429],
        [0.9, 0.1429],
        [0.9, 0.8571],
        [0.1, 0.8571],
      ],
      [
        [0.2, 0.2857],
        [0.8, 0.2857],
        [0.8, 0.7143],
        [0.2, 0.7143],
      ],
    ]);
  });

  it("drops a pinhole", () => {
    const rows = Array.from({ length: 12 }, (_, y) =>
      y === 5 ? `${"#".repeat(5)}.${"#".repeat(6)}` : "#".repeat(12),
    );
    expect(shapeWithHoles(rows)).toHaveLength(1);
  });

  it("keeps the outside and the seven largest holes among many", () => {
    // Nine holes, one to nine pixels wide and three rows high, side by side.
    const hole = (size: number) => ".".repeat(size);
    const row = [
      "#",
      ...Array.from({ length: 9 }, (_, i) => hole(i + 1)),
      "",
    ].join("#");
    const rows = [
      "#".repeat(row.length),
      ...Array.from({ length: 3 }, () => row),
      "#".repeat(row.length),
    ];
    const rings = shapeWithHoles(rows);
    expect(rings).toHaveLength(MAX_RINGS);
    // The outside first, then the holes from the widest down: 9 to 3 wide.
    const widths = rings.slice(1).map((ring) => {
      const xs = ring.map(([x]) => x);
      return Math.round((Math.max(...xs) - Math.min(...xs)) * row.length);
    });
    expect(widths).toEqual([9, 8, 7, 6, 5, 4, 3]);
  });

  it("gives no ring for an empty mask", () => {
    expect(shape(["....", "...."])).toEqual([]);
  });

  it("drops a ring that has fewer than three points after simplifying", () => {
    expect(
      shapeRings(
        [
          {
            pixels: 5,
            ring: [
              [0, 0],
              [10, 0],
            ],
          },
        ],
        10,
        10,
      ),
    ).toEqual([]);
  });

  it("holds a ring of a large round part to 200 points", () => {
    const radius = 250;
    const size = radius * 2 + 2;
    const rows = Array.from({ length: size }, (_, y) =>
      Array.from({ length: size }, (_, x) =>
        (x - radius) ** 2 + (y - radius) ** 2 <= radius ** 2 ? "#" : ".",
      ).join(""),
    );
    const rings = shape(rows);
    expect(rings).toHaveLength(1);
    const points = rings[0] ?? [];
    expect(points.length).toBeLessThanOrEqual(MAX_RING_POINTS);
    expect(points.length).toBeGreaterThan(30);
    for (const [x, y] of points) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });

  it("rounds to four decimals", () => {
    const [ring] = shape(["###", "###", "###", "###", "###", "###", "###"]);
    expect(ring).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    const [third] = shapeRings(
      [
        {
          pixels: 9,
          ring: [
            [1, 1],
            [2, 1],
            [2, 2],
          ],
        },
      ],
      3,
      3,
    );
    expect(third).toEqual([
      [0.3333, 0.3333],
      [0.6667, 0.3333],
      [0.6667, 0.6667],
    ]);
  });
});
