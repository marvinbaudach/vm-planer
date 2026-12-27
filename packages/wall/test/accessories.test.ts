import { describe, expect, it, vi } from "vitest";
import {
  ACCESSORIES,
  ACCESSORY_BOX,
  FIXTURE_KINDS,
  allowsDisplay,
  applyProposal,
  createFixture,
  displaysFor,
  displaysForProduct,
  isAccessory,
  moveGarment,
  placeProduct,
  setDisplay,
  setQuantity,
  slotRefusal,
  type Fixture,
  type FixtureType,
  type Proposal,
} from "../src/index.ts";
import { emptyProject, emptyRail } from "./builders.ts";
import { TEST_ACCESSORIES } from "./test-accessories.ts";

// The catalogue knows one bag, one pair of shoes and one belt: not a brand's own range.
vi.mock("../src/collections/index.ts", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../src/collections/index.ts")>();
  const { TEST_ACCESSORIES: accessories } =
    await import("./test-accessories.ts");
  return {
    ...original,
    ALL_PRODUCTS: [...original.ALL_PRODUCTS, ...accessories],
    productById: (id: string) =>
      accessories.find((product) => product.id === id) ??
      original.productById(id),
  };
});

const COAT = "maxmara-icon-coat";
const mannequin = createFixture({
  id: "m",
  type: "mannequin",
  origin: "added",
  x: 0.2,
  width: 0.1,
});
const table = createFixture({
  id: "t",
  type: "table",
  origin: "added",
  x: 0.1,
  width: 0.3,
});
const shelf = createFixture({
  id: "s",
  type: "shelf",
  origin: "added",
  x: 0.5,
  width: 0.3,
});
const SURFACES: readonly Fixture[] = [table, shelf];

describe("accessories", () => {
  it("are the bag, the shoes and the belt, each with a box of real size", () => {
    expect([...ACCESSORIES].sort()).toEqual(["bag", "belt", "shoes"]);
    expect(isAccessory("bag")).toBe(true);
    expect(isAccessory("coat")).toBe(false);
    expect(isAccessory(undefined)).toBe(false);
    expect(ACCESSORY_BOX).toEqual({
      bag: { width: 34, height: 26 },
      shoes: { width: 30, height: 13 },
      belt: { width: 12, height: 7 },
    });
  });
});

describe("displaysFor", () => {
  it("gives an accessory only `standing`, on a table and a shelf only", () => {
    for (const { category } of TEST_ACCESSORIES) {
      expect(displaysFor("table", category)).toEqual(["standing"]);
      expect(displaysFor("shelf", category)).toEqual(["standing"]);
      for (const type of ["rail", "mannequin", "cabinet"] as const) {
        expect(displaysFor(type, category)).toEqual([]);
      }
    }
  });

  it("never gives a garment `standing`, and leaves its first display `folded_single`", () => {
    const types: readonly FixtureType[] = [
      "rail",
      "mannequin",
      "table",
      "shelf",
      "cabinet",
    ];
    for (const type of types) {
      expect(displaysFor(type, "coat")).not.toContain("standing");
      expect(displaysFor(type, undefined)).not.toContain("standing");
    }
    expect(displaysFor("table", "coat")).toEqual([
      "folded_single",
      "folded_stack",
      "flat",
    ]);
    expect(displaysFor("shelf", "hat")[0]).toBe("folded_single");
    expect(displaysFor("rail", "coat")).toEqual([
      "hanging_front",
      "hanging_side",
    ]);
  });

  it("is `displaysForProduct` for a product by id; an unknown one is a garment", () => {
    expect(displaysForProduct("table", "test-bag")).toEqual(["standing"]);
    expect(displaysForProduct("table", COAT)).not.toContain("standing");
    expect(displaysForProduct("table", "unknown")).not.toContain("standing");
  });

  it("is a subset of what the fixture type allows", () => {
    for (const type of ["rail", "mannequin", "table", "shelf"] as const) {
      for (const category of ["coat", "bag"] as const) {
        for (const display of displaysFor(type, category)) {
          expect(allowsDisplay(type, display)).toBe(true);
          expect(FIXTURE_KINDS[type].allowedDisplays).toContain(display);
        }
      }
    }
  });
});

describe("slotRefusal for an accessory", () => {
  it("refuses each accessory on a rail and on all three mannequin slots", () => {
    for (const { id } of TEST_ACCESSORIES) {
      expect(slotRefusal("rail", 0, id)).toBe("accessoryOffSurface");
      for (const slotIndex of [0, 1, 2]) {
        expect(slotRefusal("mannequin", slotIndex, id)).toBe(
          "accessoryOffSurface",
        );
      }
    }
  });

  it("takes each accessory on a table and a shelf", () => {
    for (const { id } of TEST_ACCESSORIES) {
      expect(slotRefusal("table", 0, id)).toBeNull();
      expect(slotRefusal("shelf", 0, id)).toBeNull();
    }
  });
});

describe("placing an accessory", () => {
  it("takes each one on a table and a shelf only as `standing`, quantity 1", () => {
    for (const fixture of SURFACES) {
      for (const { id } of TEST_ACCESSORIES) {
        const placed = placeProduct(fixture, 0, id);
        expect(placed.slots[0]).toEqual({
          productId: id,
          display: "standing",
          quantity: 1,
        });
      }
    }
  });

  it("leaves a rail and a mannequin alone", () => {
    const rail = emptyRail();
    for (const { id } of TEST_ACCESSORIES) {
      expect(placeProduct(rail, 0, id)).toBe(rail);
      for (const slotIndex of [0, 1, 2]) {
        expect(placeProduct(mannequin, slotIndex, id)).toBe(mannequin);
      }
    }
  });

  it("refuses every display but `standing` for an accessory, and `standing` for a garment", () => {
    for (const fixture of SURFACES) {
      const bag = placeProduct(fixture, 0, "test-bag");
      for (const display of [
        "folded_single",
        "folded_stack",
        "flat",
        "hanging_front",
        "worn",
      ] as const) {
        expect(setDisplay(bag, 0, display)).toBe(bag);
      }
      const coat = placeProduct(fixture, 0, COAT);
      expect(setDisplay(coat, 0, "standing")).toBe(coat);
      expect(setDisplay(coat, 0, "flat").slots[0]?.display).toBe("flat");
    }
  });

  it("has no quantity: a stack's count does not touch an accessory", () => {
    const bag = placeProduct(table, 0, "test-bag");
    expect(setQuantity(bag, 0, 4)).toBe(bag);
  });

  it("fits the display when it replaces a stack, and when a garment replaces it", () => {
    const stacked = setDisplay(placeProduct(table, 0, COAT), 0, "folded_stack");
    expect(stacked.slots[0]?.quantity).toBe(3);
    const bagOnStack = placeProduct(stacked, 0, "test-bag");
    expect(bagOnStack.slots[0]).toEqual({
      productId: "test-bag",
      display: "standing",
      quantity: 1,
    });
    const coatOnBag = placeProduct(bagOnStack, 0, COAT);
    expect(coatOnBag.slots[0]).toEqual({
      productId: COAT,
      display: "folded_single",
      quantity: 1,
    });
    const flat = setDisplay(placeProduct(table, 0, COAT), 0, "flat");
    expect(placeProduct(flat, 0, "maxmara-dress").slots[0]?.display).toBe(
      "flat",
    );
  });
});

describe("moving an accessory", () => {
  it("goes from a table to a shelf as `standing`, and is refused by a rail", () => {
    const placed = placeProduct(table, 0, "test-bag");
    const rail = emptyRail({ id: "r" });
    const project = emptyProject({ fixtures: [placed, shelf, rail] });
    const moved = moveGarment(
      project,
      { fixtureId: "t", slotIndex: 0 },
      { fixtureId: "s", slotIndex: 1 },
    );
    expect(moved.fixtures[1]?.slots[1]).toEqual({
      productId: "test-bag",
      display: "standing",
      quantity: 1,
    });
    expect(
      moveGarment(
        project,
        { fixtureId: "t", slotIndex: 0 },
        { fixtureId: "r", slotIndex: 0 },
      ),
    ).toBe(project);
  });

  it("swaps with a garment, each keeping a display its new slot takes", () => {
    const withBag = placeProduct(table, 0, "test-bag");
    const withCoat = setDisplay(
      placeProduct(shelf, 0, COAT),
      0,
      "folded_stack",
    );
    const project = emptyProject({ fixtures: [withBag, withCoat] });
    const swapped = moveGarment(
      project,
      { fixtureId: "t", slotIndex: 0 },
      { fixtureId: "s", slotIndex: 0 },
    );
    expect(swapped.fixtures[0]?.slots[0]).toEqual({
      productId: COAT,
      display: "folded_stack",
      quantity: 3,
    });
    expect(swapped.fixtures[1]?.slots[0]).toEqual({
      productId: "test-bag",
      display: "standing",
      quantity: 1,
    });
  });
});

describe("a proposal with accessories", () => {
  const propose = (
    fixtureId: string,
    productId: string,
    display: Proposal["placements"][number]["display"],
    quantity = 1,
  ): Proposal["placements"][number] => ({
    fixtureId,
    slotIndex: 0,
    productId,
    display,
    quantity,
    reason: "x",
  });

  it("keeps an accessory `standing` on a table and leaves out any other display", () => {
    const project = emptyProject({ fixtures: [table] });
    const run = (placement: Proposal["placements"][number]) =>
      applyProposal(project, { placements: [placement], notes: [] }).fixtures[0]
        ?.slots[0] ?? null;
    expect(run(propose("t", "test-bag", "standing"))).toEqual({
      productId: "test-bag",
      display: "standing",
      quantity: 1,
    });
    expect(run(propose("t", "test-bag", "folded_single"))).toBeNull();
    expect(run(propose("t", "test-bag", "standing", 2))).toBeNull();
    expect(run(propose("t", COAT, "standing"))).toBeNull();
  });

  it("leaves an accessory off a rail and a mannequin", () => {
    const rail = emptyRail({ id: "r" });
    const project = emptyProject({ fixtures: [rail, mannequin] });
    const result = applyProposal(project, {
      placements: [
        propose("r", "test-bag", "hanging_front"),
        propose("m", "test-shoes", "worn"),
      ],
      notes: [],
    });
    for (const fixture of result.fixtures) {
      expect(fixture.slots.every((slot) => slot === null)).toBe(true);
    }
  });
});
