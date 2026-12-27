import { describe, expect, it } from "vitest";
import {
  FIXTURE_HEIGHT,
  FIXTURE_KINDS,
  FRONT_DROP,
  FixtureSchema,
  MIN_FIXTURE_HEIGHT,
  SNAP_DISTANCE,
  TABLE_BODY_FROM,
  boxOf,
  createFixture,
  defaultBox,
  fixtureBox,
  floorLine,
  moveFixtureY,
  setFixtureHeight,
  sketchBoxOf,
  sketchScale,
  snapTo,
  type Fixture,
} from "../src/index.ts";
import { emptyRail } from "./builders.ts";

const boxed = (y: number, height: number, over: Partial<Fixture> = {}) =>
  emptyRail({ y, height, ...over });

describe("defaultBox and boxOf", () => {
  it("is today's box: the type's height on the region's bottom edge", () => {
    expect(defaultBox("rail")).toEqual({
      y: 1 - FIXTURE_HEIGHT.rail,
      height: 0.47,
    });
    expect(defaultBox("table").y + defaultBox("table").height).toBeCloseTo(1);
  });

  it("is the fixture's own box when it has one, else today's", () => {
    expect(boxOf(boxed(0.2, 0.3))).toEqual({ y: 0.2, height: 0.3 });
    expect(boxOf(emptyRail())).toEqual(defaultBox("rail"));
  });
});

describe("sketchBoxOf", () => {
  it("keeps the detected box of a rail, a mannequin and a cabinet", () => {
    for (const type of ["rail", "mannequin", "cabinet"] as const) {
      expect(sketchBoxOf(type, 0.3, 0.4)).toEqual({ y: 0.3, height: 0.4 });
    }
  });

  it("grows a table upward by the goods zone and keeps its bottom edge", () => {
    const box = sketchBoxOf("table", 0.7, 0.2);
    expect(box.height).toBeCloseTo(0.2 / (1 - TABLE_BODY_FROM));
    expect(box.y + box.height).toBeCloseTo(0.9);
  });

  it("cuts a table's box at the region's top", () => {
    const box = sketchBoxOf("table", 0.1, 0.5);
    expect(box.y).toBe(0);
    expect(box.height).toBeCloseTo(0.6);
  });

  it("grows a shelf upward by one row pitch, so its boards lie at the thirds of the box", () => {
    const box = sketchBoxOf("shelf", 0.33, 0.37);
    const rows = FIXTURE_KINDS.shelf.rows;
    expect(box.y + box.height).toBeCloseTo(0.7);
    expect(box.height).toBeCloseTo(0.37 * (rows / (rows - 1)));
    const third = box.height / rows;
    expect(box.y + third).toBeCloseTo(0.33);
    expect(box.y + 2 * third).toBeCloseTo(0.515);
    expect(box.y + 3 * third).toBeCloseTo(0.7);
  });

  it("cuts a shelf's box at the region's top and keeps its bottom edge", () => {
    const box = sketchBoxOf("shelf", 0.1, 0.4);
    expect(box.y).toBe(0);
    expect(box.height).toBeCloseTo(0.5);
  });

  it("clamps a box that leaves the region", () => {
    expect(sketchBoxOf("rail", 0.8, 0.5)).toEqual({ y: 0.5, height: 0.5 });
    expect(sketchBoxOf("rail", 0.5, 0).height).toBe(MIN_FIXTURE_HEIGHT);
  });
});

describe("sketchScale", () => {
  it("is null without a detected rail, mannequin or cabinet that has a box", () => {
    expect(sketchScale([])).toBeNull();
    expect(sketchScale([emptyRail()])).toBeNull();
    expect(sketchScale([boxed(0.3, 0.6, { origin: "added" })])).toBeNull();
    expect(
      sketchScale([boxed(0.3, 0.6, { origin: "detected", type: "table" })]),
    ).toBeNull();
  });

  it("is the height over the type's height, and the bottom edge", () => {
    const scale = sketchScale([boxed(0.3, 0.47 * 1.5, { origin: "detected" })]);
    expect(scale?.scale).toBeCloseTo(1.5);
    expect(scale?.floor).toBeCloseTo(0.3 + 0.47 * 1.5);
  });

  it("takes the median, the mean of the middle two for an even count", () => {
    const rail = (y: number, height: number) =>
      boxed(y, height, { origin: "detected" });
    const odd = sketchScale([
      rail(0.2, 0.47),
      rail(0.2, 0.94),
      rail(0.1, 0.47 * 1.2),
    ]);
    expect(odd?.scale).toBeCloseTo(1.2);
    const even = sketchScale([rail(0.5, 0.47), rail(0.3, 0.47 * 2)]);
    expect(even?.scale).toBeCloseTo(1.5);
    expect(even?.floor).toBeCloseTo((0.97 + 1.24) / 2);
  });
});

describe("FixtureSchema with a box", () => {
  it("parses a stored fixture without the fields", () => {
    const parsed = FixtureSchema.safeParse(emptyRail());
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data).not.toHaveProperty("y");
  });

  it("accepts a box inside the region", () => {
    expect(FixtureSchema.safeParse(boxed(0.4, 0.6)).success).toBe(true);
  });

  it("rejects one field alone, an empty box and a box outside the region", () => {
    expect(FixtureSchema.safeParse(emptyRail({ y: 0.4 })).success).toBe(false);
    expect(FixtureSchema.safeParse(emptyRail({ height: 0.4 })).success).toBe(
      false,
    );
    expect(FixtureSchema.safeParse(boxed(0.4, 0)).success).toBe(false);
    expect(FixtureSchema.safeParse(boxed(0.6, 0.5)).success).toBe(false);
    expect(FixtureSchema.safeParse(boxed(-0.1, 0.5)).success).toBe(false);
  });
});

describe("createFixture with a box", () => {
  const spec = {
    id: "r",
    type: "rail",
    origin: "added",
    x: 0.1,
    width: 0.3,
  } as const;

  it("carries the box, clamped into the region", () => {
    expect(createFixture({ ...spec, y: 0.3, height: 0.5 })).toMatchObject({
      y: 0.3,
      height: 0.5,
    });
    expect(createFixture({ ...spec, y: 0.9, height: 0.5 })).toMatchObject({
      y: 0.5,
      height: 0.5,
    });
    expect(createFixture({ ...spec, y: 0.2, height: 4 })).toMatchObject({
      y: 0,
      height: 1,
    });
    expect(createFixture({ ...spec, y: 0.2, height: 0 })).toMatchObject({
      height: MIN_FIXTURE_HEIGHT,
    });
  });

  it("has no box without both fields", () => {
    expect(createFixture(spec)).not.toHaveProperty("y");
    expect(createFixture({ ...spec, y: 0.3 })).not.toHaveProperty("height");
  });
});

describe("moveFixtureY", () => {
  it("moves the box and keeps its height", () => {
    expect(moveFixtureY(boxed(0.3, 0.4), 0.34)).toMatchObject({
      y: 0.34,
      height: 0.4,
    });
  });

  it("clamps to the region and answers the same fixture when nothing changes", () => {
    const low = boxed(0.6, 0.4);
    expect(moveFixtureY(low, 0.7)).toBe(low);
    const high = boxed(0, 0.4);
    expect(moveFixtureY(high, -0.02)).toBe(high);
    expect(moveFixtureY(boxed(0.3, 0.4), 2)).toMatchObject({ y: 0.6 });
  });

  it("ignores a position that is not a number, and float dust", () => {
    const fixture = boxed(0.3, 0.4);
    expect(moveFixtureY(fixture, Number.NaN)).toBe(fixture);
    expect(moveFixtureY(fixture, 0.3 + 1e-12)).toBe(fixture);
  });

  it("starts from today's box for a fixture without one", () => {
    const bare = emptyRail();
    expect(moveFixtureY(bare, 1)).toBe(bare);
    expect(moveFixtureY(bare, 0.5)).toMatchObject({ y: 0.5, height: 0.47 });
  });
});

describe("setFixtureHeight", () => {
  it("keeps the bottom edge", () => {
    const next = setFixtureHeight(boxed(0.3, 0.4), 0.5);
    expect(next.height).toBeCloseTo(0.5);
    expect((next.y ?? 0) + (next.height ?? 0)).toBeCloseTo(0.7);
  });

  it("stops at the minimum and at the region's top", () => {
    expect(setFixtureHeight(boxed(0.3, 0.4), 0.01).height).toBe(
      MIN_FIXTURE_HEIGHT,
    );
    expect(setFixtureHeight(boxed(0.3, 0.4), 2)).toMatchObject({
      y: 0,
      height: 0.7,
    });
  });

  it("answers the same fixture when nothing changes", () => {
    const top = boxed(0, 0.7);
    expect(setFixtureHeight(top, 0.9)).toBe(top);
    const least = boxed(0.5, MIN_FIXTURE_HEIGHT);
    expect(setFixtureHeight(least, 0)).toBe(least);
    expect(setFixtureHeight(least, Number.NaN)).toBe(least);
  });

  it("starts from today's box for a fixture without one", () => {
    const next = setFixtureHeight(emptyRail(), 0.49);
    expect(next.height).toBeCloseTo(0.49);
    expect((next.y ?? 0) + (next.height ?? 0)).toBeCloseTo(1);
  });
});

describe("floorLine", () => {
  it("is the region's bottom edge without a detected fixture that has a box", () => {
    expect(floorLine([])).toBe(1);
    expect(floorLine([emptyRail()])).toBe(1);
  });

  it("is the line the photo's fixtures stand on", () => {
    const standing = boxed(0.3, 0.4, { origin: "detected" });
    expect(floorLine([standing])).toBeCloseTo(0.7);
  });
});

describe("snapTo", () => {
  it("takes the line when the value is within the snap distance", () => {
    expect(snapTo(0.69, [0.7])).toBe(0.7);
    expect(snapTo(0.7 + SNAP_DISTANCE * 0.99, [0.7])).toBe(0.7);
  });

  it("keeps the value when no line is near enough", () => {
    expect(snapTo(0.6, [0.7])).toBe(0.6);
    expect(snapTo(0.5, [])).toBe(0.5);
  });

  it("takes the nearest of several lines", () => {
    expect(snapTo(0.71, [0.7, 0.72, 0.9])).toBe(0.72);
  });
});

describe("fixtureBox of a fixture in front", () => {
  const front = (over: Partial<Fixture> = {}): Fixture =>
    emptyRail({ depth: "front", ...over });
  const bottomOf = (box: { top: number; height: number }): number =>
    box.top + box.height;
  const inside = (box: ReturnType<typeof fixtureBox>): void => {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.left + box.width).toBeLessThanOrEqual(1 + 1e-12);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(bottomOf(box)).toBeLessThanOrEqual(1 + 1e-12);
  };

  it("draws a fixture away from the edges 1.12 times as large, around its bottom centre", () => {
    const box = fixtureBox(front({ x: 0.3, width: 0.3, y: 0.2, height: 0.5 }));
    expect(box.width).toBeCloseTo(0.336, 12);
    expect(box.height).toBeCloseTo(0.56, 12);
    expect(box.left).toBeCloseTo(0.3 - 0.018, 12);
    expect(bottomOf(box)).toBeCloseTo(0.7 + FRONT_DROP, 12);
  });

  it("keeps the left edge at 0 for a fixture at the region's left edge", () => {
    const box = fixtureBox(front({ x: 0, width: 0.3 }));
    expect(box.left).toBe(0);
    expect(box.width).toBeCloseTo(0.336, 12);
    inside(box);
  });

  it("keeps the right edge at 1 for a fixture at the region's right edge", () => {
    const box = fixtureBox(front({ x: 0.7, width: 0.3 }));
    expect(box.left + box.width).toBeCloseTo(1, 12);
    expect(box.width).toBeCloseTo(0.336, 12);
    inside(box);
  });

  it("stands on the region's bottom edge without a box of its own, not 0.09 below it", () => {
    const box = fixtureBox(front());
    expect(bottomOf(box)).toBeCloseTo(1, 12);
    expect(box.height).toBeCloseTo(0.47 * 1.12, 12);
  });

  it("stops at the region's bottom edge for a box that ends below 1 - FRONT_DROP", () => {
    const box = fixtureBox(front({ y: 0.6, height: 0.4 }));
    expect(bottomOf(box)).toBeCloseTo(1, 12);
    expect(box.height).toBeCloseTo(0.448, 12);
  });

  it("shrinks the scale for a fixture wider than 1 / 1.12", () => {
    const box = fixtureBox(front({ x: 0, width: 1 }));
    expect(box.width).toBeCloseTo(1, 12);
    expect(box.left).toBe(0);
    expect(box.height).toBeCloseTo(0.47, 12);
    inside(box);
  });

  it("cuts the top at 0 and ends the box at the bottom edge when it does not fit", () => {
    const box = fixtureBox(front({ y: 0, height: 0.8 }));
    expect(box.top).toBe(0);
    expect(box.height).toBeCloseTo(0.89, 12);
    inside(box);
  });

  it("never leaves the region, whatever the box", () => {
    for (const x of [0, 0.2, 0.7]) {
      for (const [y, height] of [
        [0, 1],
        [0.5, 0.5],
        [0.1, 0.3],
      ] as const) {
        inside(fixtureBox(front({ x, width: 0.3, y, height })));
      }
    }
  });

  it("does not scale a fixture on the wall or a registered one in front", () => {
    expect(fixtureBox(emptyRail({ x: 0, width: 0.3 }))).toEqual({
      left: 0,
      top: 0.53,
      width: 0.3,
      height: 0.47,
    });
    const registered = front({ origin: "detected", y: 0.2, height: 0.4 });
    expect(fixtureBox(registered)).toEqual({
      left: 0.1,
      top: 0.2,
      width: 0.3,
      height: 0.4,
    });
  });
});
