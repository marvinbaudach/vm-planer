import { describe, expect, it, vi } from "vitest";
import {
  ALL_PRODUCTS,
  applyProposal,
  createFixture,
  placeProduct,
  slotRefusal,
  slotTakes,
  type Proposal,
} from "../src/index.ts";
import { emptyProject, emptyRail } from "./builders.ts";
import { TEST_HAT } from "./test-hat.ts";

// The catalogue knows one hat for these tests: no brand sells one any more.
vi.mock("../src/collections/index.ts", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../src/collections/index.ts")>();
  const { TEST_HAT: hat } = await import("./test-hat.ts");
  return {
    ...original,
    ALL_PRODUCTS: [...original.ALL_PRODUCTS, hat],
    productById: (id: string) =>
      id === hat.id ? hat : original.productById(id),
  };
});

const mannequin = createFixture({
  id: "m",
  type: "mannequin",
  origin: "added",
  x: 0.2,
  width: 0.1,
});

const hasCategory = (...categories: string[]) =>
  ALL_PRODUCTS.filter(({ category }) => categories.includes(category));
const BOTTOMS = hasCategory("trousers", "skirt");
const HATS = hasCategory("hat");
const ACCESSORY_PRODUCTS = hasCategory("bag", "shoes", "belt");
const TOPS = ALL_PRODUCTS.filter(
  (product) =>
    !BOTTOMS.includes(product) &&
    !HATS.includes(product) &&
    !ACCESSORY_PRODUCTS.includes(product),
);

describe("slotTakes", () => {
  it("gives a mannequin's upper body everything but a bottom or a hat", () => {
    for (const { id } of TOPS) {
      expect(slotRefusal("mannequin", 0, id)).toBeNull();
      expect(slotRefusal("mannequin", 1, id)).toBe("topOnBottom");
      expect(slotRefusal("mannequin", 2, id)).toBe("headNotHat");
    }
    for (const { id } of BOTTOMS) {
      expect(slotRefusal("mannequin", 0, id)).toBe("bottomOnTop");
      expect(slotRefusal("mannequin", 1, id)).toBeNull();
      expect(slotRefusal("mannequin", 2, id)).toBe("headNotHat");
    }
    for (const { id } of HATS) {
      expect(slotRefusal("mannequin", 0, id)).toBe("hatOffHead");
      expect(slotRefusal("mannequin", 1, id)).toBe("hatOffHead");
      expect(slotRefusal("mannequin", 2, id)).toBeNull();
    }
  });

  it("counts the skirts with the trousers as bottoms", () => {
    expect(BOTTOMS.map(({ category }) => category)).toContain("skirt");
    expect(slotTakes("mannequin", 1, "maxmara-skirt")).toBe(true);
    expect(slotTakes("mannequin", 0, "akris-skirt")).toBe(false);
    expect(slotTakes("mannequin", 1, "maxmara-skirt")).toBe(true);
    expect(slotTakes("mannequin", 0, "maxmara-trousers")).toBe(false);
  });

  it("takes everything but a hat on a rail, a table, a shelf and a cabinet", () => {
    for (const type of ["rail", "table", "shelf", "cabinet"] as const) {
      for (const { id } of [...TOPS, ...BOTTOMS]) {
        expect(slotTakes(type, 0, id)).toBe(true);
      }
      for (const { id } of HATS) {
        expect(slotRefusal(type, 0, id)).toBe("hatOffHead");
      }
    }
  });

  it("takes a product it does not know anywhere", () => {
    for (const slotIndex of [0, 1, 2]) {
      expect(slotTakes("mannequin", slotIndex, "unknown")).toBe(true);
    }
    expect(slotTakes("rail", 0, "unknown")).toBe(true);
  });
});

describe("the rule where products are placed", () => {
  it("placeProduct leaves a mannequin alone when the slot does not take the product", () => {
    expect(placeProduct(mannequin, 0, "maxmara-trousers")).toBe(mannequin);
    expect(placeProduct(mannequin, 1, "maxmara-icon-coat")).toBe(mannequin);
    expect(placeProduct(mannequin, 0, TEST_HAT.id)).toBe(mannequin);
    expect(placeProduct(mannequin, 2, "maxmara-icon-coat")).toBe(mannequin);
    const dressed = placeProduct(mannequin, 0, "maxmara-icon-coat");
    expect(placeProduct(dressed, 0, "maxmara-trousers")).toBe(dressed);
    expect(placeProduct(dressed, 0, "maxmara-dress").slots[0]?.productId).toBe(
      "maxmara-dress",
    );
    expect(placeProduct(mannequin, 2, TEST_HAT.id).slots[2]?.productId).toBe(
      TEST_HAT.id,
    );
  });

  it("placeProduct leaves a rail alone when the product is a hat", () => {
    const rail = emptyRail();
    expect(placeProduct(rail, 0, TEST_HAT.id)).toBe(rail);
  });

  it("applyProposal leaves out a placement its slot does not take", () => {
    const worn = (slotIndex: number, productId: string, reason: string) => ({
      fixtureId: "m",
      slotIndex,
      productId,
      display: "worn" as const,
      quantity: 1,
      reason,
    });
    const proposal: Proposal = {
      placements: [
        worn(0, "maxmara-trousers", "falsch"),
        worn(1, "maxmara-icon-coat", "falsch"),
        worn(2, "maxmara-icon-coat", "falsch"),
        worn(0, TEST_HAT.id, "falsch"),
        worn(0, "maxmara-blazer", "oben"),
        worn(1, "maxmara-trousers", "unten"),
        worn(2, TEST_HAT.id, "Kopf"),
      ],
      notes: [],
    };
    const result = applyProposal(
      emptyProject({ fixtures: [mannequin] }),
      proposal,
    );
    expect(
      result.fixtures[0]?.slots.map((slot) => slot?.productId ?? null),
    ).toEqual(["maxmara-blazer", "maxmara-trousers", TEST_HAT.id]);
  });

  it("applyProposal leaves a hat off a rail and keeps the product of any collection", () => {
    const rail = emptyRail({ id: "r" });
    const hang = (slotIndex: number, productId: string) => ({
      fixtureId: "r",
      slotIndex,
      productId,
      display: "hanging_front" as const,
      quantity: 3,
      reason: "x",
    });
    const result = applyProposal(emptyProject({ fixtures: [rail] }), {
      placements: [hang(0, TEST_HAT.id), hang(1, "ralphlauren-coat")],
      notes: [],
    });
    expect(
      result.fixtures[0]?.slots.map((slot) => slot?.productId ?? null),
    ).toEqual([null, "ralphlauren-coat", null, null]);
  });
});
