import type { Placement, SlotRef } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  FADED,
  carrying,
  focusOf,
  reachOf,
} from "../../src/wall/step2/carry.ts";
import type { Held } from "../../src/wall/step2/held.ts";

const PLACEMENT: Placement = {
  productId: "boss-suede-jacket",
  display: "hanging_front",
  quantity: 3,
};
const OWN: SlotRef = { fixtureId: "rail", slotIndex: 1 };
const SIBLING: SlotRef = { fixtureId: "rail", slotIndex: 2 };
const OTHER: SlotRef = { fixtureId: "shelf", slotIndex: 0 };
const THIRD: SlotRef = { fixtureId: "table", slotIndex: 0 };

const product: Held = { productId: "boss-suede-jacket", by: "drag" };
const garment: Held = {
  productId: "boss-suede-jacket",
  by: "drag",
  from: { ...OWN, placement: PLACEMENT },
};
const hovered: Held = { productId: "boss-suede-jacket", by: "hover" };

describe("carrying", () => {
  it("is true for a drag only", () => {
    expect(carrying(null)).toBe(false);
    expect(carrying(hovered)).toBe(false);
    expect(carrying(product)).toBe(true);
    expect(carrying(garment)).toBe(true);
  });
});

describe("FADED", () => {
  it("fades to 45 % and lifts for a fixture with keyboard focus", () => {
    expect(FADED).toBe("opacity-45 has-[:focus-visible]:opacity-100");
  });
});

describe("reachOf", () => {
  it("reaches nothing while nothing is carried", () => {
    expect(reachOf(null, null, OTHER)).toBeNull();
    expect(reachOf("rail", null, OTHER)).toBeNull();
  });

  it("reaches nothing for a hovered product", () => {
    expect(reachOf(null, hovered, OTHER)).toBeNull();
    expect(reachOf("rail", hovered, OTHER)).toBeNull();
  });

  it("reaches the fixture of any slot a product from the collection enters", () => {
    expect(reachOf(null, product, OWN)).toBe("rail");
    expect(reachOf(null, product, OTHER)).toBe("shelf");
    expect(reachOf("shelf", product, THIRD)).toBe("table");
  });

  it("does not reach the fixture a garment was lifted from while nothing is reached", () => {
    expect(reachOf(null, garment, OWN)).toBeNull();
  });

  it("reaches the fixture of another slot of its own fixture", () => {
    expect(reachOf(null, garment, SIBLING)).toBe("rail");
  });

  it("reaches the fixture of a slot of another fixture", () => {
    expect(reachOf(null, garment, OTHER)).toBe("shelf");
    expect(reachOf("rail", garment, OTHER)).toBe("shelf");
  });

  it("reaches its own fixture when the garment is back over its own slot after something was reached", () => {
    expect(reachOf("shelf", garment, OWN)).toBe("rail");
    expect(reachOf("rail", garment, OWN)).toBe("rail");
  });
});

describe("focusOf", () => {
  const none = {
    held: null,
    reached: null,
    moving: null,
    pointed: null,
    selected: null,
  };

  it("is the moved fixture, else the pointed one, else the selected one at rest", () => {
    expect(focusOf({ ...none, moving: "a", pointed: "b", selected: "c" })).toBe(
      "a",
    );
    expect(focusOf({ ...none, pointed: "b", selected: "c" })).toBe("b");
    expect(focusOf({ ...none, selected: "c" })).toBe("c");
    expect(focusOf({ ...none, selected: null })).toBeNull();
  });

  it("is not changed by a hovered product", () => {
    expect(focusOf({ ...none, held: hovered, pointed: "b" })).toBe("b");
  });

  it("is nothing while a piece is carried and nothing is reached", () => {
    expect(
      focusOf({
        ...none,
        held: product,
        moving: "a",
        pointed: "b",
        selected: "c",
      }),
    ).toBeNull();
  });

  it("is the reached fixture while a piece is carried", () => {
    expect(
      focusOf({
        ...none,
        held: garment,
        reached: "shelf",
        pointed: "b",
        selected: "c",
      }),
    ).toBe("shelf");
  });
});
