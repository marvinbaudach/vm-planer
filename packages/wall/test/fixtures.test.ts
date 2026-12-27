import { describe, expect, it } from "vitest";
import {
  FIXTURE_KINDS,
  FixtureSchema,
  MIN_FIXTURE_WIDTH,
  createFixture,
  moveFixture,
  moveFixtureY,
  resizeFixture,
  setColumns,
  setDepth,
  setFixtureHeight,
  snapColumns,
  standsOnFloor,
  toFloor,
  type Fixture,
  type FixtureType,
} from "../src/index.ts";
import { deepFreeze, emptyRail, placement } from "./builders.ts";

const TYPES: readonly FixtureType[] = [
  "rail",
  "mannequin",
  "table",
  "shelf",
  "cabinet",
];

describe("createFixture", () => {
  it.each(TYPES)(
    "builds a valid, empty %s with the default columns",
    (type) => {
      const fixture = createFixture({
        id: "f",
        type,
        origin: "added",
        x: 0.1,
        width: 0.2,
      });
      expect(FixtureSchema.safeParse(fixture).success).toBe(true);
      expect(fixture.columns).toBe(FIXTURE_KINDS[type].defaultColumns);
      expect(fixture.slots.every((slot) => slot === null)).toBe(true);
      expect(fixture.depth).toBe("wall");
    },
  );

  it("takes the depth when given", () => {
    const fixture = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.5,
      width: 0.1,
      depth: "front",
    });
    expect(fixture.depth).toBe("front");
  });

  it("clamps width and position so the fixture always fits", () => {
    const wide = createFixture({
      id: "a",
      type: "rail",
      origin: "added",
      x: 0.5,
      width: 3,
    });
    expect(wide).toMatchObject({ x: 0, width: 1 });
    const thin = createFixture({
      id: "b",
      type: "rail",
      origin: "added",
      x: 2,
      width: 0,
    });
    expect(thin.width).toBe(MIN_FIXTURE_WIDTH);
    expect(thin.x).toBeCloseTo(1 - MIN_FIXTURE_WIDTH);
    const left = createFixture({
      id: "c",
      type: "rail",
      origin: "added",
      x: -1,
      width: 0.3,
    });
    expect(left.x).toBe(0);
    for (const fixture of [wide, thin, left]) {
      expect(FixtureSchema.safeParse(fixture).success).toBe(true);
    }
  });
});

describe("createFixture with numbers that are not numbers", () => {
  it("counts a non-finite x as 0 and a non-finite width as the minimum", () => {
    const fixture = createFixture({
      id: "n",
      type: "rail",
      origin: "detected",
      x: Number.NaN,
      width: Number.NaN,
    });
    expect(fixture).toMatchObject({ x: 0, width: MIN_FIXTURE_WIDTH });
    expect(FixtureSchema.safeParse(fixture).success).toBe(true);
    const infinite = createFixture({
      id: "i",
      type: "rail",
      origin: "detected",
      x: Number.POSITIVE_INFINITY,
      width: Number.NEGATIVE_INFINITY,
    });
    expect(infinite).toMatchObject({ x: 0, width: MIN_FIXTURE_WIDTH });
    expect(FixtureSchema.safeParse(infinite).success).toBe(true);
  });
});

describe("resizeFixture", () => {
  const rail4 = (): Fixture =>
    deepFreeze(
      emptyRail({
        slots: [
          placement({ productId: "a" }),
          placement({ productId: "b" }),
          placement({ productId: "c" }),
          placement({ productId: "d" }),
        ],
      }),
    );

  const shelf = (columns: number, slots: Fixture["slots"]): Fixture =>
    deepFreeze({
      ...emptyRail(),
      type: "shelf",
      columns,
      rows: 3,
      slots,
    });

  const ids = (fixture: Fixture): (string | null)[] =>
    fixture.slots.map((slot) => slot?.productId ?? null);

  it("keeps columns 0 and 1 when a rail goes from 4 to 2", () => {
    const resized = resizeFixture(rail4(), 2);
    expect(resized.columns).toBe(2);
    expect(ids(resized)).toEqual(["a", "b"]);
    expect(FixtureSchema.safeParse(resized).success).toBe(true);
  });

  it("pads with null when a rail goes from 2 to 6", () => {
    const two = resizeFixture(rail4(), 2);
    const six = resizeFixture(two, 6);
    expect(ids(six)).toEqual(["a", "b", null, null, null, null]);
  });

  it("keeps each row's surviving columns on a shelf", () => {
    const two = shelf(2, [
      placement({ productId: "a", display: "flat" }),
      placement({ productId: "b", display: "flat" }),
      null,
      placement({ productId: "c", display: "flat" }),
      placement({ productId: "d", display: "flat" }),
      null,
    ]);
    const three = resizeFixture(two, 3);
    expect(ids(three)).toEqual([
      "a",
      "b",
      null,
      null,
      "c",
      null,
      "d",
      null,
      null,
    ]);
    const one = resizeFixture(three, 1);
    expect(ids(one)).toEqual(["a", null, "d"]);
    expect(FixtureSchema.safeParse(one).success).toBe(true);
  });

  it("changes columns and slots only", () => {
    const original = rail4();
    const resized = resizeFixture(original, 6);
    expect({ ...resized, columns: 4, slots: original.slots }).toEqual(original);
  });

  it("returns the identical fixture for a column count the type does not allow", () => {
    const original = rail4();
    expect(resizeFixture(original, 3)).toBe(original);
  });

  it("returns the identical fixture for the current column count", () => {
    const original = rail4();
    expect(resizeFixture(original, 4)).toBe(original);
  });
});

describe("moveFixture", () => {
  const rail = (): Fixture => deepFreeze(emptyRail({ x: 0.2, width: 0.3 }));

  it("moves to a position inside the region", () => {
    expect(moveFixture(rail(), 0.5).x).toBe(0.5);
  });

  it("clamps to the left edge and to the right edge minus the width", () => {
    expect(moveFixture(rail(), 0.9).x).toBeCloseTo(0.7);
    expect(moveFixture(rail(), -1).x).toBe(0);
  });

  it("returns the identical fixture for NaN, infinity and the current x", () => {
    const original = rail();
    expect(moveFixture(original, Number.NaN)).toBe(original);
    expect(moveFixture(original, Number.POSITIVE_INFINITY)).toBe(original);
    expect(moveFixture(original, 0.2)).toBe(original);
    expect(moveFixture(emptyRail({ x: 0.7 }), 0.95)).toMatchObject({ x: 0.7 });
  });

  it("ends a run of left steps at the edge, although float dust is left of the last one", () => {
    // 0.4 - 10 * 0.04 is 4.2e-17, not 0.
    let fixture = emptyRail({ x: 0.4, width: 0.28 });
    for (let press = 0; press < 10; press += 1) {
      fixture = moveFixture(fixture, fixture.x - 0.04);
    }
    expect(fixture.x).toBeCloseTo(0, 12);
    expect(moveFixture(fixture, fixture.x - 0.04)).toBe(fixture);
  });

  it("ends a run of right steps at the edge, although float dust is left of the last one", () => {
    // The 14th step lands on 0.59, 1e-16 short of the edge at 1 - 0.41, which is 0.5900000000000001.
    let fixture = emptyRail({ x: 0.03, width: 0.41 });
    for (let press = 0; press < 14; press += 1) {
      fixture = moveFixture(fixture, fixture.x + 0.04);
    }
    expect(fixture.x).toBeCloseTo(0.59, 12);
    expect(moveFixture(fixture, fixture.x + 0.04)).toBe(fixture);
  });

  it("changes x only and parses", () => {
    const original = rail();
    const moved = moveFixture(original, 0.9);
    expect({ ...moved, x: original.x }).toEqual(original);
    expect(FixtureSchema.safeParse(moved).success).toBe(true);
  });
});

describe("snapColumns", () => {
  const rail = (): Fixture => deepFreeze(emptyRail({ x: 0.2, width: 0.3 }));

  it.each([
    [0.36, 4],
    [0.38, 6],
    [0, 2],
    [5, 6],
  ])(
    "snaps a rail to the count nearest to a width of %s: %s",
    (width, count) => {
      expect(snapColumns(rail(), width)).toBe(count);
    },
  );

  it("gives a tie to the smaller count", () => {
    // Pitch 0.25, widths 0.5, 1 and 1.5; 0.75 is exactly between the first two.
    const wide = emptyRail({ x: 0, width: 1 });
    expect(snapColumns(wide, 0.75)).toBe(2);
  });

  it("gives a tie to the smaller count when float error tips the distances", () => {
    // Pitch 0.075: the distances from 0.375 to 0.3 and to 0.45 are 0.07500000000000001
    // and 0.07499999999999996, so only a tolerance sees the tie.
    expect(snapColumns(rail(), 0.375)).toBe(4);
  });

  it("ignores counts that do not fit the region", () => {
    const wide = emptyRail({ x: 0, width: 0.8 });
    expect(snapColumns(wide, 5)).toBe(4);
  });

  it("gives the current count for a width that is not a number", () => {
    expect(snapColumns(rail(), Number.NaN)).toBe(4);
  });

  it("gives the current count for a type with one allowed count", () => {
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.5,
      width: 0.1,
    });
    expect(snapColumns(mannequin, 0.9)).toBe(1);
    const cabinet = createFixture({
      id: "c",
      type: "cabinet",
      origin: "detected",
      x: 0,
      width: 0.14,
    });
    expect(snapColumns(cabinet, 0.9)).toBe(0);
  });
});

describe("setColumns", () => {
  const rail = (overrides: Partial<Fixture> = {}): Fixture =>
    deepFreeze(
      emptyRail({
        x: 0.2,
        width: 0.3,
        slots: [
          placement({ productId: "maxmara-icon-coat" }),
          placement({ productId: "maxmara-dress" }),
          placement({ productId: "maxmara-blazer", display: "hanging_side" }),
          null,
        ],
        ...overrides,
      }),
    );

  it("grows to 6 columns on the left edge and keeps the third slot", () => {
    const grown = setColumns(rail(), 6, "left");
    expect(grown.columns).toBe(6);
    expect(grown.width).toBeCloseTo(0.45);
    expect(grown.x).toBe(0.2);
    expect(grown.slots[2]?.productId).toBe("maxmara-blazer");
    expect(grown.slots).toHaveLength(6);
  });

  it("grows to 6 columns on the right edge", () => {
    const grown = setColumns(rail(), 6, "right");
    expect(grown.width).toBeCloseTo(0.45);
    expect(grown.x).toBeCloseTo(0.05);
  });

  it("shrinks to 2 columns on the right edge and drops the blazer", () => {
    const shrunk = setColumns(rail(), 2, "right");
    expect(shrunk.width).toBeCloseTo(0.15);
    expect(shrunk.x).toBeCloseTo(0.35);
    expect(shrunk.slots.map((slot) => slot?.productId)).toEqual([
      "maxmara-icon-coat",
      "maxmara-dress",
    ]);
  });

  it("pulls x back so a rail at the right edge stays inside", () => {
    const grown = setColumns(rail({ x: 0.7 }), 6, "left");
    expect(grown.width).toBeCloseTo(0.45);
    expect(grown.x).toBeCloseTo(0.55);
  });

  it("clamps x at 0 when growing to the left would leave the region", () => {
    const grown = setColumns(rail({ x: 0.1 }), 6, "right");
    expect(grown.x).toBe(0);
  });

  it("keeps each row's placements and grows a shelf by half from 2 to 3 columns", () => {
    const shelf: Fixture = deepFreeze({
      ...emptyRail(),
      type: "shelf",
      width: 0.16,
      x: 0.55,
      columns: 2,
      rows: 3,
      slots: [
        null,
        null,
        placement({
          productId: "maxmara-knit",
          display: "folded_stack",
          quantity: 3,
        }),
        placement({ productId: "maxmara-blouse", display: "folded_single" }),
        null,
        placement({ productId: "maxmara-icon-coat", display: "flat" }),
      ],
    });
    const grown = setColumns(shelf, 3, "left");
    expect(grown.width).toBeCloseTo(shelf.width * 1.5);
    expect(grown.slots.map((slot) => slot?.productId ?? null)).toEqual([
      null,
      null,
      null,
      "maxmara-knit",
      "maxmara-blouse",
      null,
      null,
      "maxmara-icon-coat",
      null,
    ]);
  });

  it("returns the identical fixture for a count that is not allowed, the current one, or a width above 1", () => {
    const original = rail();
    expect(setColumns(original, 3, "left")).toBe(original);
    expect(setColumns(original, 4, "right")).toBe(original);
    const wide = rail({ width: 0.8, x: 0.1 });
    expect(setColumns(wide, 6, "left")).toBe(wide);
  });

  it("fits a width that exceeds 1 by float dust to exactly 1", () => {
    // Pitch 0.1666666667, six columns: 1.0000000002, within the tolerance of the schema.
    const nearlyFull = rail({ x: 0.3333333332, width: 0.6666666668 });
    const grown = setColumns(nearlyFull, 6, "left");
    expect(grown.columns).toBe(6);
    expect(grown.width).toBe(1);
    expect(grown.x).toBe(0);
    expect(FixtureSchema.safeParse(grown).success).toBe(true);
  });

  it("returns the identical fixture for a cabinet", () => {
    const cabinet = createFixture({
      id: "c",
      type: "cabinet",
      origin: "detected",
      x: 0,
      width: 0.14,
    });
    expect(setColumns(cabinet, 2, "left")).toBe(cabinet);
  });

  it.each([2, 4, 6] as const)(
    "parses with the schema at %s columns",
    (count) => {
      for (const anchor of ["left", "right"] as const) {
        for (const x of [0, 0.2, 0.7]) {
          const result = setColumns(rail({ x }), count, anchor);
          expect(FixtureSchema.safeParse(result).success).toBe(true);
        }
      }
    },
  );
});

describe("setDepth", () => {
  it("changes the depth", () => {
    expect(setDepth(deepFreeze(emptyRail()), "front").depth).toBe("front");
  });

  it("returns the identical fixture for the current depth", () => {
    const original = deepFreeze(emptyRail());
    expect(setDepth(original, "wall")).toBe(original);
  });
});

/** A fixture of `type` with a box: its top at `y`, `height` tall. */
const boxedOf = (
  type: FixtureType,
  y: number,
  height: number,
  depth: Fixture["depth"] = "wall",
): Fixture =>
  deepFreeze({
    ...createFixture({
      id: `${type}-1`,
      type,
      origin: "added",
      x: 0.2,
      width: 0.3,
    }),
    depth,
    y,
    height,
  });

describe("standsOnFloor", () => {
  it("is true for a table, a mannequin and a cabinet at both depths", () => {
    for (const type of ["table", "mannequin", "cabinet"] as const) {
      expect(standsOnFloor(boxedOf(type, 0.3, 0.4, "wall"))).toBe(true);
      expect(standsOnFloor(boxedOf(type, 0.3, 0.4, "front"))).toBe(true);
    }
  });

  it("is true for a rail and a shelf in front only", () => {
    for (const type of ["rail", "shelf"] as const) {
      expect(standsOnFloor(boxedOf(type, 0.3, 0.4, "wall"))).toBe(false);
      expect(standsOnFloor(boxedOf(type, 0.3, 0.4, "front"))).toBe(true);
    }
  });
});

describe("moveFixtureY for a fixture on the floor", () => {
  it("returns the same object for a table, a mannequin, a cabinet and a rail in front", () => {
    const standing = [
      boxedOf("table", 0.3, 0.4),
      boxedOf("mannequin", 0.3, 0.4),
      boxedOf("cabinet", 0.3, 0.4),
      boxedOf("rail", 0.3, 0.4, "front"),
    ];
    for (const fixture of standing) {
      expect(moveFixtureY(fixture, 0.1)).toBe(fixture);
      expect(moveFixtureY(fixture, 0.5)).toBe(fixture);
    }
  });

  it("still moves a rail and a shelf on the wall", () => {
    for (const type of ["rail", "shelf"] as const) {
      expect(moveFixtureY(boxedOf(type, 0.3, 0.4), 0.1)).toMatchObject({
        y: 0.1,
        height: 0.4,
      });
    }
  });
});

describe("setFixtureHeight on a table", () => {
  it("keeps the bottom edge", () => {
    const table = boxedOf("table", 0.3, 0.4);
    const taller = setFixtureHeight(table, 0.5);
    expect(taller.height).toBeCloseTo(0.5);
    expect((taller.y ?? 0) + (taller.height ?? 0)).toBeCloseTo(0.7);
  });
});

describe("toFloor", () => {
  it("puts the bottom edge on the line and keeps the height", () => {
    const placed = toFloor(boxedOf("rail", 0.1, 0.3, "front"), 0.8);
    expect(placed.height).toBe(0.3);
    expect((placed.y ?? 0) + (placed.height ?? 0)).toBeCloseTo(0.8);
  });

  it("clamps at the region's top", () => {
    const placed = toFloor(boxedOf("rail", 0.5, 0.4), 0.3);
    expect(placed.y).toBe(0);
    expect(placed.height).toBe(0.4);
  });

  it("returns the identical fixture when it already stands there, or for no number", () => {
    const standing = boxedOf("table", 0.5, 0.3);
    expect(toFloor(standing, 0.8)).toBe(standing);
    expect(toFloor(standing, Number.NaN)).toBe(standing);
  });

  it("starts from today's box for a fixture without one", () => {
    const bare = deepFreeze(
      createFixture({
        id: "t",
        type: "table",
        origin: "added",
        x: 0,
        width: 0.3,
      }),
    );
    const placed = toFloor(bare, 0.8);
    expect((placed.y ?? 0) + (placed.height ?? 0)).toBeCloseTo(0.8);
  });
});
