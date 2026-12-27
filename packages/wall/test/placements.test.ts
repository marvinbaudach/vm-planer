import { describe, expect, it } from "vitest";
import {
  FIXTURE_KINDS,
  FixtureSchema,
  clearSlot,
  createFixture,
  placeProduct,
  setDisplay,
  setQuantity,
  type Display,
  type Fixture,
  type FixtureType,
} from "../src/index.ts";
import { deepFreeze, placement } from "./builders.ts";

const TYPES: readonly FixtureType[] = [
  "rail",
  "mannequin",
  "table",
  "shelf",
  "cabinet",
];
const DISPLAYS: readonly Display[] = [
  "hanging_front",
  "hanging_side",
  "folded_single",
  "folded_stack",
  "flat",
  "worn",
];

const make = (type: FixtureType): Fixture =>
  deepFreeze(
    createFixture({ id: type, type, origin: "added", x: 0, width: 0.3 }),
  );

const withFirstSlot = (type: FixtureType, display: Display): Fixture => {
  const fixture = make(type);
  return deepFreeze({
    ...fixture,
    slots: fixture.slots.map((slot, index) =>
      index === 0 ? placement({ display }) : slot,
    ),
  });
};

describe("placeProduct", () => {
  it("puts the type's first allowed display into an empty slot", () => {
    expect(placeProduct(make("rail"), 1, "maxmara-icon-coat").slots[1]).toEqual(
      {
        productId: "maxmara-icon-coat",
        display: "hanging_front",
        quantity: 3,
      },
    );
    expect(
      placeProduct(make("shelf"), 0, "maxmara-knit").slots[0]?.display,
    ).toBe("folded_single");
    expect(
      placeProduct(make("mannequin"), 1, "maxmara-trousers").slots[1]?.display,
    ).toBe("worn");
  });

  it("swaps the product in an occupied slot and keeps display and quantity", () => {
    const stack = deepFreeze({
      ...make("table"),
      slots: [placement({ display: "folded_stack", quantity: 4 }), null, null],
    });
    expect(placeProduct(stack, 0, "maxmara-knit").slots[0]).toEqual({
      productId: "maxmara-knit",
      display: "folded_stack",
      quantity: 4,
    });
  });

  it.each(["table", "shelf"] as const)(
    "adds a hand-placed piece as a stack on an all-stack %s",
    (type) => {
      const fixture = deepFreeze({
        ...make(type),
        slots: [
          placement({ display: "folded_stack", quantity: 3 }),
          null,
          null,
        ],
      });
      expect(placeProduct(fixture, 1, "maxmara-knit").slots[1]).toEqual({
        productId: "maxmara-knit",
        display: "folded_stack",
        quantity: 3,
      });
    },
  );

  it.each(["table", "shelf"] as const)(
    "stands an accessory on its own on an all-stack %s",
    (type) => {
      const fixture = deepFreeze({
        ...make(type),
        slots: [
          placement({ display: "folded_stack", quantity: 3 }),
          null,
          null,
        ],
      });
      expect(placeProduct(fixture, 1, "boss-trainers").slots[1]).toEqual({
        productId: "boss-trainers",
        display: "standing",
        quantity: 1,
      });
    },
  );

  it("keeps the first allowed display on an empty or mixed fixture, rail and mannequin", () => {
    expect(
      placeProduct(make("shelf"), 0, "maxmara-knit").slots[0],
    ).toMatchObject({
      display: "folded_single",
      quantity: 1,
    });
    const mixed = deepFreeze({
      ...make("shelf"),
      slots: [placement({ display: "folded_single", quantity: 1 }), null, null],
    });
    expect(placeProduct(mixed, 1, "maxmara-knit").slots[1]).toMatchObject({
      display: "folded_single",
      quantity: 1,
    });
    expect(
      placeProduct(make("rail"), 0, "maxmara-icon-coat").slots[0],
    ).toMatchObject({
      display: "hanging_front",
      quantity: 3,
    });
    expect(
      placeProduct(make("mannequin"), 1, "maxmara-trousers").slots[1],
    ).toMatchObject({
      display: "worn",
      quantity: 1,
    });
  });

  it("returns the same fixture when the slot already holds that product", () => {
    const rail = withFirstSlot("rail", "hanging_front");
    expect(placeProduct(rail, 0, "maxmara-icon-coat")).toBe(rail);
  });

  it("is a no-op on a cabinet and on an index out of range", () => {
    const cabinet = make("cabinet");
    expect(placeProduct(cabinet, 0, "maxmara-icon-coat")).toBe(cabinet);
    const rail = make("rail");
    expect(placeProduct(rail, 4, "maxmara-icon-coat")).toBe(rail);
    expect(placeProduct(rail, -1, "maxmara-icon-coat")).toBe(rail);
    expect(placeProduct(rail, 0.5, "maxmara-icon-coat")).toBe(rail);
  });

  it("leaves the input untouched and returns a valid fixture", () => {
    const rail = make("rail");
    const placed = placeProduct(rail, 0, "maxmara-icon-coat");
    expect(placed).not.toBe(rail);
    expect(rail.slots[0]).toBeNull();
    expect(FixtureSchema.safeParse(placed).success).toBe(true);
  });
});

describe("setDisplay", () => {
  it.each(
    TYPES.flatMap((type) =>
      DISPLAYS.map((display) => [type, display] as const),
    ),
  )("%s with %s", (type, display) => {
    const allowed = FIXTURE_KINDS[type].allowedDisplays;
    const first = allowed[0];
    const fixture =
      first === undefined ? make(type) : withFirstSlot(type, first);
    const next = setDisplay(fixture, 0, display);
    if (allowed.includes(display) && display !== first) {
      expect(next.slots[0]?.display).toBe(display);
      expect(FixtureSchema.safeParse(next).success).toBe(true);
    } else {
      expect(next).toBe(fixture);
    }
  });

  it("is a no-op on an empty slot", () => {
    const table = make("table");
    expect(setDisplay(table, 0, "flat")).toBe(table);
  });

  it("returns the same fixture when the slot already has that display", () => {
    const stack = deepFreeze({
      ...make("table"),
      slots: [placement({ display: "folded_stack", quantity: 5 }), null, null],
    });
    const next = setDisplay(stack, 0, "folded_stack");
    expect(next).toBe(stack);
    expect(next.slots[0]?.quantity).toBe(5);
  });

  it("sets quantity 3 for a folded stack and 1 when leaving it", () => {
    const stacked = setDisplay(
      withFirstSlot("table", "folded_single"),
      0,
      "folded_stack",
    );
    expect(stacked.slots[0]).toMatchObject({
      display: "folded_stack",
      quantity: 3,
    });
    const flat = setDisplay(stacked, 0, "flat");
    expect(flat.slots[0]).toMatchObject({ display: "flat", quantity: 1 });
  });
});

describe("setDisplay on a rail", () => {
  it("keeps the quantity between the two hanging displays", () => {
    const three = setQuantity(withFirstSlot("rail", "hanging_front"), 0, 3);
    const side = setDisplay(three, 0, "hanging_side");
    expect(side.slots[0]).toMatchObject({
      display: "hanging_side",
      quantity: 3,
    });
    expect(setDisplay(side, 0, "hanging_front").slots[0]?.quantity).toBe(3);
  });
});

describe("placeProduct on a rail of threes", () => {
  const railWith = (quantities: readonly (number | null)[]): Fixture =>
    deepFreeze({
      ...make("rail"),
      slots: quantities.map((quantity, index) =>
        quantity === null
          ? null
          : placement({
              productId: `maxmara-piece-${String(index)}`,
              display: index === 0 ? "hanging_front" : "hanging_side",
              quantity,
            }),
      ),
    });

  it("takes the quantity of the first occupied section", () => {
    const placed = placeProduct(
      railWith([null, 3, 5, null]),
      3,
      "maxmara-icon-coat",
    );
    expect(placed.slots[3]).toEqual({
      productId: "maxmara-icon-coat",
      display: "hanging_front",
      quantity: 3,
    });
    expect(FixtureSchema.safeParse(placed).success).toBe(true);
  });

  it("hangs in threes on an empty rail and takes the first section's number on a stocked one", () => {
    expect(
      placeProduct(railWith([null, null, null, null]), 2, "maxmara-icon-coat")
        .slots[2]?.quantity,
    ).toBe(3);
    expect(
      placeProduct(railWith([5, 2, null, null]), 2, "maxmara-icon-coat")
        .slots[2]?.quantity,
    ).toBe(5);
  });

  it("keeps display and quantity when a product swaps into an occupied section", () => {
    const placed = placeProduct(
      railWith([3, 3, null, null]),
      1,
      "maxmara-icon-coat",
    );
    expect(placed.slots[1]).toMatchObject({
      productId: "maxmara-icon-coat",
      display: "hanging_side",
      quantity: 3,
    });
  });
});

describe("setQuantity", () => {
  const stack = (): Fixture => {
    const fixture = withFirstSlot("table", "folded_single");
    return deepFreeze(setDisplay(fixture, 0, "folded_stack"));
  };

  it("rounds, then clamps to 2 to 6", () => {
    expect(setQuantity(stack(), 0, 4.4).slots[0]?.quantity).toBe(4);
    expect(setQuantity(stack(), 0, 4.6).slots[0]?.quantity).toBe(5);
    expect(setQuantity(stack(), 0, 0).slots[0]?.quantity).toBe(2);
    expect(setQuantity(stack(), 0, 99).slots[0]?.quantity).toBe(6);
  });

  it("clamps an infinite value to the ends of the range", () => {
    expect(setQuantity(stack(), 0, Infinity).slots[0]?.quantity).toBe(6);
    expect(setQuantity(stack(), 0, -Infinity).slots[0]?.quantity).toBe(2);
  });

  it("returns the same fixture when the quantity does not change", () => {
    const full = stack();
    expect(setQuantity(full, 0, 3)).toBe(full);
    expect(setQuantity(full, 0, 3.2)).toBe(full);
    expect(setQuantity(full, 0, -Infinity)).not.toBe(full);
    const top = setQuantity(full, 0, 6);
    expect(setQuantity(top, 0, 99)).toBe(top);
    expect(setQuantity(top, 0, Infinity)).toBe(top);
  });

  it("only applies to a stack or a hanging piece", () => {
    const single = withFirstSlot("table", "folded_single");
    expect(setQuantity(single, 0, 4)).toBe(single);
    const mannequin = withFirstSlot("mannequin", "worn");
    expect(setQuantity(mannequin, 0, 4)).toBe(mannequin);
  });

  it("sets a hanging piece, rounded and clamped to 2 to 6", () => {
    const rail = withFirstSlot("rail", "hanging_front");
    expect(setQuantity(rail, 0, 4).slots[0]?.quantity).toBe(4);
    expect(setQuantity(rail, 0, 4.6).slots[0]?.quantity).toBe(5);
    expect(setQuantity(rail, 0, 99).slots[0]?.quantity).toBe(6);
    const side = withFirstSlot("rail", "hanging_side");
    const three = setQuantity(side, 0, 3);
    expect(three.slots[0]).toMatchObject({
      display: "hanging_side",
      quantity: 3,
    });
    expect(setQuantity(three, 0, -Infinity).slots[0]?.quantity).toBe(2);
    expect(FixtureSchema.safeParse(three).success).toBe(true);
  });

  it("never takes a garment on a rail below 2", () => {
    const rail = withFirstSlot("rail", "hanging_front");
    expect(rail.slots[0]?.quantity).toBe(3);
    const two = setQuantity(rail, 0, 2);
    expect(two.slots[0]?.quantity).toBe(2);
    for (const asked of [1, 0, -4, 1.4]) {
      expect(setQuantity(two, 0, asked)).toBe(two);
      expect(setQuantity(rail, 0, asked).slots[0]?.quantity).toBe(2);
    }
  });

  it("ignores an empty slot and a value that is not a number", () => {
    const table = make("table");
    expect(setQuantity(table, 0, 4)).toBe(table);
    const full = stack();
    expect(setQuantity(full, 0, Number.NaN)).toBe(full);
  });
});

describe("clearSlot", () => {
  it("empties an occupied slot", () => {
    const rail = withFirstSlot("rail", "hanging_front");
    expect(clearSlot(rail, 0).slots[0]).toBeNull();
  });

  it("is a no-op on an empty slot and on an index out of range", () => {
    const rail = make("rail");
    expect(clearSlot(rail, 0)).toBe(rail);
    expect(clearSlot(rail, 9)).toBe(rail);
  });
});
