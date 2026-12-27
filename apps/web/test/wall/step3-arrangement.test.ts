import {
  MAX_ARRANGED_FIXTURES,
  ArrangementSchema,
  createFixture,
  placeProduct,
  setDisplay,
  setFinish,
  type Fixture,
  type Product,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { buildArrangement } from "../../src/wall/step3/arrangement.ts";
import { COLLECTION } from "./test-collection.ts";

const fixture = (
  id: string,
  type: Fixture["type"],
  x: number,
  origin: Fixture["origin"] = "added",
): Fixture => createFixture({ id, type, origin, x, width: 0.1 });

const rail = (x: number, origin: Fixture["origin"] = "added"): Fixture =>
  placeProduct(
    placeProduct(
      fixture(`rail-${String(x)}`, "rail", x, origin),
      0,
      "boss-suede-jacket",
    ),
    1,
    "boss-suit-jacket",
  );

describe("buildArrangement", () => {
  it("is empty for no fixtures", () => {
    expect(buildArrangement([], COLLECTION)).toEqual([]);
  });

  it("lists a fixture without a piece, detected or added, with no pieces", () => {
    const arrangement = buildArrangement(
      [fixture("c", "cabinet", 0.5), fixture("a", "rail", 0.1, "detected")],
      COLLECTION,
    );
    expect(arrangement).toEqual([
      { type: "rail", origin: "detected", pieces: [] },
      { type: "cabinet", origin: "added", pieces: [] },
    ]);
    expect(ArrangementSchema.safeParse(arrangement).success).toBe(true);
  });

  it("lists a fixture with pieces among fixtures without, left to right", () => {
    const arrangement = buildArrangement(
      [
        fixture("a", "rail", 0.1, "detected"),
        rail(0.3),
        fixture("t", "table", 0.6, "detected"),
      ],
      COLLECTION,
    );
    expect(arrangement.map((entry) => entry.pieces.length)).toEqual([0, 2, 0]);
  });

  it("lists the fixtures left to right, whatever order they are stored in", () => {
    const arrangement = buildArrangement(
      [rail(0.6, "detected"), rail(0.1)],
      COLLECTION,
    );
    expect(arrangement.map((entry) => entry.origin)).toEqual([
      "added",
      "detected",
    ]);
  });

  it("gives each occupied slot as the product's name, display and quantity", () => {
    const stack = setDisplay(
      placeProduct(fixture("t", "table", 0.3), 0, "boss-knit-polo"),
      0,
      "folded_stack",
    );
    expect(buildArrangement([rail(0.1), stack], COLLECTION)).toEqual([
      {
        type: "rail",
        origin: "added",
        pieces: [
          {
            product: "Veloursjacke Malbano",
            display: "hanging_front",
            quantity: 3,
          },
          {
            product: "Anzugsakko Huge",
            display: "hanging_front",
            quantity: 3,
          },
        ],
      },
      {
        type: "table",
        origin: "added",
        pieces: [
          {
            product: "Polo-Pullover Lancione",
            display: "folded_stack",
            quantity: 3,
          },
        ],
      },
    ]);
  });

  it("includes a product that has no photo, and skips empty slots", () => {
    const photoless: Product = {
      id: "scarf",
      name: "Grey scarf",
      category: "knit",
      colorName: "Grey",
      imageUrl: "",
      swatch: "#888888",
    };
    const table = placeProduct(fixture("t", "table", 0.3), 1, "scarf");
    expect(buildArrangement([table], [photoless])).toEqual([
      {
        type: "table",
        origin: "added",
        pieces: [
          { product: "Grey scarf", display: "folded_single", quantity: 1 },
        ],
      },
    ]);
  });

  it("marks the two slots of a mannequin as top and bottom", () => {
    const mannequin = placeProduct(
      placeProduct(fixture("m", "mannequin", 0.2), 0, "boss-suede-jacket"),
      1,
      "boss-trousers",
    );
    const [entry] = buildArrangement([mannequin], COLLECTION);
    expect(entry?.pieces).toEqual([
      {
        product: "Veloursjacke Malbano",
        display: "worn",
        quantity: 1,
        position: "top",
      },
      {
        product: "Hose Kaiton",
        display: "worn",
        quantity: 1,
        position: "bottom",
      },
    ]);
  });

  it("leaves out a product the collection does not know", () => {
    expect(
      buildArrangement([placeProduct(rail(0.1), 2, "ghost")], COLLECTION)[0]
        ?.pieces,
    ).toHaveLength(2);
  });

  it("keeps the leftmost fixtures when there are more than the server takes, and passes the server's schema", () => {
    const many = Array.from({ length: MAX_ARRANGED_FIXTURES + 3 }, (_, i) =>
      rail(i / 100),
    );
    const arrangement = buildArrangement(many, COLLECTION);
    expect(arrangement).toHaveLength(MAX_ARRANGED_FIXTURES);
    expect(ArrangementSchema.safeParse(arrangement).success).toBe(true);
  });

  it("keeps the fixtures with pieces first when there are more than the server takes, in left-to-right order", () => {
    const empties = Array.from({ length: MAX_ARRANGED_FIXTURES }, (_, i) =>
      fixture(`e${String(i)}`, "cabinet", i / 100),
    );
    const stocked = [0.8, 0.85, 0.9].map((x) => rail(x));
    const arrangement = buildArrangement([...stocked, ...empties], COLLECTION);
    expect(arrangement).toHaveLength(MAX_ARRANGED_FIXTURES);
    expect(arrangement.map((entry) => entry.pieces.length > 0)).toEqual([
      ...Array.from({ length: MAX_ARRANGED_FIXTURES - 3 }, () => false),
      true,
      true,
      true,
    ]);
    expect(ArrangementSchema.safeParse(arrangement).success).toBe(true);
  });

  it("keeps the leftmost stocked fixtures when more than the server takes are stocked", () => {
    const total = MAX_ARRANGED_FIXTURES + 2;
    const named = Array.from({ length: total }, (_, i): Product => ({
      id: `p${String(i)}`,
      name: `Piece ${String(i)}`,
      category: "coat",
      colorName: "Camel",
      imageUrl: "",
      swatch: "#B4824E",
    }));
    // One stocked rail per product, the product's number is its place from the left; stored
    // right to left.
    const many = named
      .map((piece, i) =>
        placeProduct(fixture(`r${String(i)}`, "rail", i / 100), 0, piece.id),
      )
      .reverse();
    const arrangement = buildArrangement(many, named);
    const kept = arrangement.map((entry) => entry.pieces[0]?.product);
    expect(kept).toHaveLength(MAX_ARRANGED_FIXTURES);
    expect(kept[0]).toBe("Piece 0");
    expect(kept[MAX_ARRANGED_FIXTURES - 1]).toBe(
      `Piece ${String(MAX_ARRANGED_FIXTURES - 1)}`,
    );
    expect(kept).not.toContain(`Piece ${String(MAX_ARRANGED_FIXTURES)}`);
    expect(kept).not.toContain(`Piece ${String(MAX_ARRANGED_FIXTURES + 1)}`);
  });

  it("returns every fixture, left to right, when there are no more than the server takes", () => {
    const fixtures = Array.from({ length: MAX_ARRANGED_FIXTURES }, (_, i) =>
      i % 2 === 0
        ? fixture(`e${String(i)}`, "cabinet", i / 100)
        : rail(i / 100),
    );
    const arrangement = buildArrangement([...fixtures].reverse(), COLLECTION);
    expect(arrangement.map((entry) => entry.type)).toEqual(
      fixtures.map((entry) => entry.type),
    );
  });

  it("does not change the fixtures it is given", () => {
    const fixtures = [rail(0.6), rail(0.1)];
    const before = JSON.stringify(fixtures);
    buildArrangement(fixtures, COLLECTION);
    expect(JSON.stringify(fixtures)).toBe(before);
  });

  it("passes a fixture's finish on, and leaves the key out without one", () => {
    const [finished, bare] = buildArrangement(
      [setFinish(rail(0.1), "brass"), rail(0.5)],
      COLLECTION,
    );
    expect(finished?.finish).toBe("brass");
    expect(bare).toBeDefined();
    expect(bare !== undefined && "finish" in bare).toBe(false);
  });

  it("lists a finished fixture without a piece, with its finish", () => {
    expect(
      buildArrangement(
        [setFinish(fixture("t", "table", 0.3), "oak")],
        COLLECTION,
      ),
    ).toEqual([{ type: "table", origin: "added", finish: "oak", pieces: [] }]);
  });

  it("passes the server's schema with a finish on", () => {
    const arrangement = buildArrangement(
      [setFinish(rail(0.1), "chrome")],
      COLLECTION,
    );
    expect(ArrangementSchema.safeParse(arrangement).success).toBe(true);
  });
});
