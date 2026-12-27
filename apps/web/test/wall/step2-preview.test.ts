import {
  createFixture,
  placeProduct,
  type Fixture,
  type Placement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import type { Held } from "../../src/wall/step2/held.ts";
import { landingOf } from "../../src/wall/step2/preview.ts";

const rail = (slots: Fixture["slots"]): Fixture => ({
  ...createFixture({
    id: "r",
    type: "rail",
    origin: "added",
    x: 0,
    width: 0.3,
  }),
  slots,
});
const table = (): Fixture =>
  createFixture({ id: "t", type: "table", origin: "added", x: 0, width: 0.3 });

const COAT: Placement = {
  productId: "boss-suede-jacket",
  display: "hanging_front",
  quantity: 3,
};
const hover = (productId: string): Held => ({ productId, by: "hover" });
const drag = (productId: string): Held => ({ productId, by: "drag" });

describe("landingOf", () => {
  it("shows nothing when nothing is held", () => {
    expect(
      landingOf(rail([null, null, null, null]), 0, null, true, true),
    ).toEqual({
      aimed: false,
      ghost: null,
    });
  });

  it("puts a hovered product on the selected slot only, as the type's first display", () => {
    const fixture = rail([null, null, null, null]);
    expect(
      landingOf(fixture, 0, hover("boss-suit-jacket"), true, false),
    ).toEqual({
      aimed: true,
      ghost: {
        productId: "boss-suit-jacket",
        display: "hanging_front",
        quantity: 3,
      },
    });
    expect(
      landingOf(fixture, 1, hover("boss-suit-jacket"), false, false),
    ).toEqual({
      aimed: false,
      ghost: null,
    });
    // Being over a slot does not matter for a hover; the click goes to the selected one.
    expect(
      landingOf(fixture, 1, hover("boss-suit-jacket"), false, true).aimed,
    ).toBe(false);
  });

  it("matches what placeProduct leaves in the slot, an occupied one keeping its display", () => {
    const fixture = rail([
      { productId: "boss-suede-jacket", display: "hanging_side", quantity: 3 },
      null,
      null,
      null,
    ]);
    const { ghost } = landingOf(
      fixture,
      0,
      hover("boss-suit-jacket"),
      true,
      false,
    );
    expect(ghost).toEqual(
      placeProduct(fixture, 0, "boss-suit-jacket").slots[0],
    );
    expect(ghost?.display).toBe("hanging_side");
  });

  it("puts a dragged product on the slot it is over, not on the selected one", () => {
    const fixture = rail([null, null, null, null]);
    expect(
      landingOf(fixture, 2, drag("boss-knit-polo"), false, true).ghost
        ?.productId,
    ).toBe("boss-knit-polo");
    expect(landingOf(fixture, 2, drag("boss-knit-polo"), true, false)).toEqual({
      aimed: false,
      ghost: null,
    });
  });

  it("draws no ghost and no ring for the product the selected slot already holds on a hover", () => {
    const fixture = rail([COAT, null, null, null]);
    expect(
      landingOf(fixture, 0, hover("boss-suede-jacket"), true, false),
    ).toEqual({
      aimed: false,
      ghost: null,
    });
  });

  it("rings a slot a dragged product is over even when it already holds that product", () => {
    const fixture = rail([COAT, null, null, null]);
    expect(
      landingOf(fixture, 0, drag("boss-suede-jacket"), false, true),
    ).toEqual({
      aimed: true,
      ghost: null,
    });
  });

  it("puts a carried garment on the slot it is over, fitted to the slot's type", () => {
    const carried: Held = {
      productId: "boss-suede-jacket",
      by: "drag",
      from: { fixtureId: "r", slotIndex: 0, placement: COAT },
    };
    expect(
      landingOf(rail([COAT, null, null, null]), 2, carried, false, true),
    ).toEqual({
      aimed: true,
      ghost: COAT,
    });
    expect(landingOf(table(), 1, carried, false, true).ghost).toEqual({
      productId: "boss-suede-jacket",
      display: "folded_single",
      quantity: 1,
    });
  });

  it("shows nothing over the slot the garment was lifted from, nor away from a slot", () => {
    const carried: Held = {
      productId: "boss-suede-jacket",
      by: "drag",
      from: { fixtureId: "r", slotIndex: 0, placement: COAT },
    };
    const fixture = rail([COAT, null, null, null]);
    expect(landingOf(fixture, 0, carried, false, true)).toEqual({
      aimed: false,
      ghost: null,
    });
    expect(landingOf(fixture, 1, carried, false, false)).toEqual({
      aimed: false,
      ghost: null,
    });
  });

  it("shows no landing on a mannequin slot that does not take the piece, dragged or hovered", () => {
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0,
      width: 0.1,
    });
    const none = { aimed: false, ghost: null };
    // Trousers over the top slot, a top over the bottom slot.
    expect(landingOf(mannequin, 0, drag("boss-trousers"), false, true)).toEqual(
      none,
    );
    expect(
      landingOf(mannequin, 1, drag("boss-suede-jacket"), false, true),
    ).toEqual(none);
    expect(
      landingOf(mannequin, 0, hover("boss-trousers"), true, false),
    ).toEqual(none);
    // A garment carried from a rail lands by the same rule.
    const carried = (placement: Placement): Held => ({
      productId: placement.productId,
      by: "drag",
      from: { fixtureId: "r", slotIndex: 0, placement },
    });
    expect(landingOf(mannequin, 1, carried(COAT), false, true)).toEqual(none);
    expect(landingOf(mannequin, 0, carried(COAT), false, true).aimed).toBe(
      true,
    );
    expect(
      landingOf(mannequin, 1, drag("boss-trousers"), false, true).aimed,
    ).toBe(true);
  });

  describe("a carried stack over a stack of the same product", () => {
    const stack = (
      quantity: number,
      productId = "boss-knit-polo",
    ): Placement => ({
      productId,
      display: "folded_stack",
      quantity,
    });
    const carrying = (placement: Placement): Held => ({
      productId: placement.productId,
      by: "drag",
      from: { fixtureId: "t", slotIndex: 0, placement },
    });
    const shelf = (target: Placement): Fixture => ({
      ...createFixture({
        id: "s",
        type: "shelf",
        origin: "added",
        x: 0,
        width: 0.3,
      }),
      slots: [target, null],
    });

    it("shows the merged stack as the ghost", () => {
      expect(
        landingOf(shelf(stack(3)), 0, carrying(stack(2)), false, true),
      ).toEqual({ aimed: true, ghost: stack(5) });
    });

    it("shows what fits when the rest stays behind", () => {
      expect(
        landingOf(shelf(stack(3)), 0, carrying(stack(4)), false, true).ghost,
      ).toEqual(stack(5));
    });

    it("is not aimed and has no ghost when no piece fits", () => {
      expect(
        landingOf(shelf(stack(6)), 0, carrying(stack(2)), false, true),
      ).toEqual({ aimed: false, ghost: null });
    });

    it("lands as before over another product, or an empty slot", () => {
      expect(
        landingOf(
          shelf(stack(3, "boss-suede-jacket")),
          0,
          carrying(stack(2)),
          false,
          true,
        ).ghost,
      ).toEqual(stack(2));
      expect(
        landingOf(shelf(stack(3)), 1, carrying(stack(2)), false, true).ghost,
      ).toEqual(stack(2));
    });
  });
});
