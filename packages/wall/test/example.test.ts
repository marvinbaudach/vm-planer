import { describe, expect, it } from "vitest";
import {
  COLLECTION,
  COLLECTION_BRAND,
  EXAMPLE_GUIDELINE,
  EXAMPLE_PROJECT,
  MAX_FABRIC_LOOK_CHARS,
  ProductSchema,
  ProjectSchema,
} from "../src/index.ts";

describe("COLLECTION", () => {
  it("parses with the product schema", () => {
    for (const product of COLLECTION) {
      expect(ProductSchema.safeParse(product).success).toBe(true);
    }
  });

  it("has ten unique ids, three of them trousers", () => {
    expect(COLLECTION).toHaveLength(10);
    expect(new Set(COLLECTION.map((product) => product.id)).size).toBe(10);
    const categories = COLLECTION.map((product) => product.category);
    expect(new Set(categories)).toEqual(
      new Set([
        "blazer",
        "trousers",
        "shirt",
        "top",
        "knit",
        "jacket",
        "shoes",
        "belt",
      ]),
    );
    expect(
      categories.filter((category) => category === "trousers"),
    ).toHaveLength(3);
  });

  it("keeps the ids the example layout places", () => {
    const ids = COLLECTION.map((product) => product.id);
    for (const id of [
      "boss-suede-jacket",
      "boss-suit-jacket",
      "boss-suit-trousers",
      "boss-knit-polo",
      "boss-shirt",
      "boss-polo",
      "boss-trousers",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("gives every product a label fabric and a look for the renderer", () => {
    for (const product of COLLECTION) {
      expect(product.fabric).toBeTruthy();
      expect(product.fabricLook?.length).toBeGreaterThan(0);
      expect(product.fabricLook?.length).toBeLessThanOrEqual(
        MAX_FABRIC_LOOK_CHARS,
      );
    }
  });

  it("names the brand", () => {
    expect(COLLECTION_BRAND).toBe("BOSS");
  });

  it("points every image at its WebP file", () => {
    for (const product of COLLECTION) {
      expect(product.imageUrl).toBe(`/wall/collection/${product.id}.webp`);
    }
  });
});

describe("COLLECTION swatches", () => {
  // Update this map when a swatch is set from its photo.
  it("gives each product its own #rrggbb colour", () => {
    expect(
      Object.fromEntries(
        COLLECTION.map((product) => [product.id, product.swatch]),
      ),
    ).toEqual({
      "boss-suit-jacket": "#aab5ca",
      "boss-suit-trousers": "#a4b6d2",
      "boss-shirt": "#d0c2b0",
      "boss-polo": "#19243e",
      "boss-knit-polo": "#baa895",
      "boss-jeans": "#192030",
      "boss-trousers": "#b39a7f",
      "boss-suede-jacket": "#322119",
      "boss-trainers": "#a48971",
      "boss-belt": "#5b240f",
    });
    expect(new Set(COLLECTION.map((product) => product.swatch)).size).toBe(
      COLLECTION.length,
    );
  });
});

describe("EXAMPLE_PROJECT", () => {
  it("parses with the project schema", () => {
    expect(ProjectSchema.safeParse(EXAMPLE_PROJECT).success).toBe(true);
  });

  it("holds the three detected entries and five fixtures of the prototype", () => {
    expect(EXAMPLE_PROJECT.detected.map((entry) => entry.id)).toEqual([
      "det-cabinet",
      "det-rail",
      "det-shelf",
    ]);
    expect(EXAMPLE_PROJECT.fixtures.map((fixture) => fixture.id)).toEqual([
      "det-cabinet",
      "det-rail",
      "det-shelf",
      "added-mannequin",
      "added-table",
    ]);
  });

  it("only places products that exist in the collection, and keeps every one of them", () => {
    const ids = new Set(COLLECTION.map((product) => product.id));
    const used = EXAMPLE_PROJECT.fixtures.flatMap((fixture) =>
      fixture.slots.flatMap((slot) => (slot === null ? [] : [slot.productId])),
    );
    expect(used).toHaveLength(8);
    for (const productId of used) {
      expect(ids.has(productId)).toBe(true);
    }
  });
});

describe("the example's table", () => {
  it("stands the BOSS trainers on it, one pair, as an object", () => {
    const table = EXAMPLE_PROJECT.fixtures.find(({ type }) => type === "table");
    expect(table?.slots).toEqual([
      { productId: "boss-trainers", display: "standing", quantity: 1 },
      null,
    ]);
  });
});

describe("the sample guideline and the collection", () => {
  it("calls the pieces by the names the collection has", () => {
    const names = new Set(COLLECTION.map((product) => product.name));
    for (const name of [
      "Anzugsakko Huge",
      "Anzughose Huge",
      "Veloursjacke Malbano",
      "Hemd Hank",
      "Polo Pallas",
      "Polo-Pullover Lancione",
      "Jeans Delaware",
      "Hose Kaiton",
    ]) {
      expect(names.has(name)).toBe(true);
      expect(EXAMPLE_GUIDELINE).toContain(name);
    }
    expect(EXAMPLE_GUIDELINE.startsWith("Markenvorgabe BOSS")).toBe(true);
  });
});
