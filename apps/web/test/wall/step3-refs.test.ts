import { createFixture, type Fixture } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_REFS, pickRefs } from "../../src/wall/step3/refs.ts";
import { TEST_BAG, TEST_BELT, TEST_SHOES } from "./test-accessories.ts";
import { COLLECTION } from "./test-collection.ts";

/** A rail whose slots hold the products in order; the count of slots is the point, not the rail's columns. */
const rail = (id: string, products: readonly string[]): Fixture => ({
  ...createFixture({ id, type: "rail", origin: "added", x: 0.1, width: 0.5 }),
  slots: products.map((productId) => ({
    productId,
    display: "hanging_front" as const,
    quantity: 3,
  })),
});

const ids = (fixtures: readonly Fixture[]): string[] =>
  pickRefs(fixtures, COLLECTION).map((product) => product.id);

describe("pickRefs", () => {
  it("is empty for an empty sketch", () => {
    expect(ids([])).toEqual([]);
    expect(ids([rail("r", [])])).toEqual([]);
  });

  it("puts the product placed most often first", () => {
    expect(
      ids([
        rail("r", [
          "boss-suede-jacket",
          "boss-suit-jacket",
          "boss-suit-jacket",
          "boss-knit-polo",
        ]),
      ]),
    ).toEqual(["boss-suit-jacket", "boss-suede-jacket", "boss-knit-polo"]);
  });

  it("counts across fixtures and breaks ties by first placement", () => {
    const fixtures = [
      rail("a", ["boss-knit-polo", "boss-suede-jacket"]),
      rail("b", ["boss-suit-jacket", "boss-suede-jacket", "boss-knit-polo"]),
    ];
    // knit and coat twice, dress once; knit was placed first.
    expect(ids(fixtures)).toEqual([
      "boss-knit-polo",
      "boss-suede-jacket",
      "boss-suit-jacket",
    ]);
  });

  it("counts a slot once, whatever its quantity", () => {
    const stacked = {
      ...rail("t", ["boss-suede-jacket", "boss-suit-jacket"]),
      slots: [
        {
          productId: "boss-suede-jacket",
          display: "folded_stack" as const,
          quantity: 6,
        },
        {
          productId: "boss-suit-jacket",
          display: "folded_single" as const,
          quantity: 1,
        },
        {
          productId: "boss-suit-jacket",
          display: "folded_single" as const,
          quantity: 1,
        },
      ],
    };
    expect(ids([stacked])).toEqual(["boss-suit-jacket", "boss-suede-jacket"]);
  });

  it("takes at most eight, and skips a product the collection does not know", () => {
    const extra = ["nine", "ten"].map((id) => ({
      ...COLLECTION[0],
      id,
    })) as typeof COLLECTION;
    const many = rail("r", [
      "a",
      "boss-suede-jacket",
      "boss-suit-jacket",
      "boss-knit-polo",
      "boss-trousers",
      "boss-shirt",
      "boss-suit-trousers",
      "boss-polo",
      "boss-jeans",
      "nine",
      "ten",
    ]);
    const fixtures = [{ ...many, columns: 11 }];
    const picked = pickRefs(fixtures, [...COLLECTION, ...extra]).map(
      (product) => product.id,
    );
    expect(picked).toHaveLength(MAX_REFS);
    expect(MAX_REFS).toBe(8);
    expect(picked).toEqual([
      "boss-suede-jacket",
      "boss-suit-jacket",
      "boss-knit-polo",
      "boss-trousers",
      "boss-shirt",
      "boss-suit-trousers",
      "boss-polo",
      "boss-jeans",
    ]);
  });

  describe("with accessories", () => {
    const table = (productIds: readonly string[]): Fixture => ({
      ...createFixture({
        id: "t",
        type: "table",
        origin: "added",
        x: 0.1,
        width: 0.5,
      }),
      slots: productIds.map((productId) => ({
        productId,
        display: "standing" as const,
        quantity: 1,
      })),
    });
    const pick = (fixtures: readonly Fixture[]): string[] =>
      pickRefs(fixtures, [...COLLECTION, TEST_BAG, TEST_SHOES, TEST_BELT]).map(
        (product) => product.id,
      );

    it("puts a placed accessory before garments that are placed more often", () => {
      expect(
        pick([
          rail("r", ["boss-suit-jacket", "boss-suit-jacket", "boss-knit-polo"]),
          table([TEST_BAG.id]),
        ]),
      ).toEqual([TEST_BAG.id, "boss-suit-jacket", "boss-knit-polo"]);
    });

    it("orders the accessories among themselves as the others, and keeps one a ref past the cap", () => {
      const garments = COLLECTION.slice(0, MAX_REFS).map(({ id }) => id);
      const picked = pick([
        rail("r", garments),
        table([TEST_SHOES.id, TEST_BELT.id, TEST_BELT.id]),
      ]);
      expect(picked).toHaveLength(MAX_REFS);
      expect(picked.slice(0, 2)).toEqual([TEST_BELT.id, TEST_SHOES.id]);
      expect(picked.slice(2)).toEqual(garments.slice(0, MAX_REFS - 2));
    });
  });
});
