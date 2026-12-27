import {
  createFixture,
  placeProduct,
  type Fixture,
  type FixtureType,
  type Placement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { fixtureBox } from "../../src/wall/step2/geometry.ts";
import {
  badgePosition,
  buildGuide,
  inGuideOrder,
} from "../../src/wall/step3/guide.ts";
import { COLLECTION } from "./test-collection.ts";

const fixtureAt = (
  id: string,
  x: number,
  slots: readonly (Placement | null)[] = [],
  type: FixtureType = "table",
  origin: Fixture["origin"] = "added",
): Fixture => {
  const base = createFixture({ id, type, origin, x, width: 0.3 });
  return {
    ...base,
    slots: base.slots.map((_, index) => slots[index] ?? null),
  };
};

const stack = (productId: string, quantity: number): Placement => ({
  productId,
  display: "folded_stack",
  quantity,
});

describe("numbering", () => {
  it("counts the fixtures from 1, left to right by x", () => {
    const guide = buildGuide(
      [
        fixtureAt("right", 0.6),
        fixtureAt("left", 0.05),
        fixtureAt("middle", 0.3),
      ],
      COLLECTION,
    );
    expect(guide.fixtures.map(({ number, id }) => [number, id])).toEqual([
      [1, "left"],
      [2, "middle"],
      [3, "right"],
    ]);
  });

  it("breaks a tie in x by id and leaves its input alone", () => {
    const input = [fixtureAt("b", 0.2), fixtureAt("a", 0.2)];
    expect(inGuideOrder(input).map(({ id }) => id)).toEqual(["a", "b"]);
    expect(input.map(({ id }) => id)).toEqual(["b", "a"]);
  });

  it("titles a block with its number, name and where it comes from", () => {
    const guide = buildGuide(
      [
        fixtureAt("det", 0.05, [], "rail", "detected"),
        fixtureAt("new", 0.5, [], "shelf", "added"),
      ],
      COLLECTION,
    );
    expect(guide.fixtures.map(({ title }) => title)).toEqual([
      "1 · Kleiderstange · vorhanden",
      "2 · Regal · neu",
    ]);
  });
});

describe("rows", () => {
  it("leaves empty slots out and names place, product and display", () => {
    const rail = placeProduct(
      placeProduct(fixtureAt("rail", 0.1, [], "rail"), 2, "boss-suit-jacket"),
      0,
      "boss-suede-jacket",
    );
    const [only] = buildGuide([rail], COLLECTION).fixtures;
    expect(
      only?.rows.map(({ place, product, display, quantity }) => [
        place,
        product?.name,
        display,
        quantity,
      ]),
    ).toEqual([
      ["Abschnitt 1", "Veloursjacke Malbano", "Hängend frontal", 3],
      ["Abschnitt 3", "Anzugsakko Huge", "Hängend frontal", 3],
    ]);
  });

  it("counts a folded stack with its quantity", () => {
    const guide = buildGuide(
      [fixtureAt("table", 0.1, [stack("boss-knit-polo", 4)])],
      COLLECTION,
    );
    expect(guide.fixtures[0]?.rows).toMatchObject([
      { display: "Gefaltet gestapelt", quantity: 4 },
    ]);
    expect(guide.totals).toMatchObject([
      { productId: "boss-knit-polo", quantity: 4 },
    ]);
  });

  it("counts a rail's section of three with its quantity and sums it", () => {
    const hung = (productId: string, quantity: number): Placement => ({
      productId,
      display: "hanging_front",
      quantity,
    });
    const guide = buildGuide(
      [
        fixtureAt(
          "rail",
          0.1,
          [
            hung("boss-suit-jacket", 3),
            hung("boss-suit-jacket", 3),
            hung("boss-suede-jacket", 3),
          ],
          "rail",
        ),
      ],
      COLLECTION,
    );
    expect(guide.fixtures[0]?.rows).toMatchObject([
      { display: "Hängend frontal", quantity: 3 },
      { display: "Hängend frontal", quantity: 3 },
      { display: "Hängend frontal", quantity: 3 },
    ]);
    expect(
      guide.totals.map(({ productId, quantity }) => [productId, quantity]),
    ).toEqual([
      ["boss-suit-jacket", 6],
      ["boss-suede-jacket", 3],
    ]);
  });

  it("gives a fixture without pieces no rows, and still a number", () => {
    const guide = buildGuide([fixtureAt("empty", 0.1)], COLLECTION);
    expect(guide.fixtures).toMatchObject([{ number: 1, rows: [] }]);
    expect(guide.totals).toEqual([]);
  });

  it("shows the id of a product the collection does not know", () => {
    const guide = buildGuide(
      [fixtureAt("table", 0.1, [stack("gone", 2)])],
      COLLECTION,
    );
    expect(guide.fixtures[0]?.rows[0]).toMatchObject({
      productId: "gone",
      product: undefined,
    });
  });
});

describe("totals", () => {
  it("sums a product over all fixtures, in the collection's order, unknown ones last", () => {
    const guide = buildGuide(
      [
        fixtureAt("a", 0.1, [stack("boss-suit-trousers", 2), stack("gone", 1)]),
        fixtureAt("b", 0.5, [
          stack("boss-suede-jacket", 1),
          stack("boss-suit-trousers", 3),
        ]),
      ],
      COLLECTION,
    );
    expect(
      guide.totals.map(({ productId, quantity }) => [productId, quantity]),
    ).toEqual([
      ["boss-suit-trousers", 5],
      ["boss-suede-jacket", 1],
      ["gone", 1],
    ]);
  });
});

describe("badgePosition", () => {
  it("is the middle of the top edge of the box the sketch draws the fixture in", () => {
    const fixture = fixtureAt("rail", 0.2, [], "rail");
    const box = fixtureBox(fixture);
    const { left, top } = badgePosition(fixture);
    expect(left).toBeCloseTo(box.left + box.width / 2);
    expect(top).toBeCloseTo(box.top);
  });

  it("follows a fixture that stands in front of the wall", () => {
    const wall = badgePosition(fixtureAt("w", 0.2, [], "rail"));
    const front = badgePosition({
      ...fixtureAt("f", 0.2, [], "rail"),
      depth: "front",
    });
    expect(front.left).toBeCloseTo(wall.left);
    expect(front.top).toBeGreaterThan(0);
    expect(front.top).not.toBeCloseTo(wall.top);
  });

  it("stays inside the sketch", () => {
    const { left, top } = badgePosition({
      ...fixtureAt("t", 0, [], "table"),
      depth: "front",
    });
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThanOrEqual(1);
  });
});
