import { describe, expect, it } from "vitest";
import {
  createFixture,
  fitPlacement,
  mergeStacks,
  moveGarment,
  moveRefusal,
  type Fixture,
  type Project,
} from "../src/index.ts";
import { deepFreeze, emptyProject, emptyRail, placement } from "./builders.ts";

const coat = placement({
  productId: "maxmara-icon-coat",
  display: "hanging_front",
  quantity: 3,
});
const knit = placement({
  productId: "maxmara-knit",
  display: "hanging_side",
  quantity: 3,
});

const rail = (id: string, slots: Fixture["slots"]): Fixture =>
  emptyRail({ id, slots });

const table = (id: string, slots: Fixture["slots"]): Fixture => ({
  ...createFixture({ id, type: "table", origin: "added", x: 0.5, width: 0.3 }),
  slots,
});

const mannequin = (id: string, slots: Fixture["slots"]): Fixture => ({
  ...createFixture({
    id,
    type: "mannequin",
    origin: "added",
    x: 0.5,
    width: 0.1,
  }),
  slots,
});

const cabinet = (id: string): Fixture => ({
  ...createFixture({
    id,
    type: "cabinet",
    origin: "added",
    x: 0.5,
    width: 0.1,
  }),
  slots: [],
});

const at = (fixtureId: string, slotIndex: number) => ({
  fixtureId,
  slotIndex,
});

const project = (...fixtures: Fixture[]): Project =>
  deepFreeze(emptyProject({ fixtures }));

const slotOf = (
  result: Project,
  fixtureId: string,
  index: number,
): Fixture["slots"][number] =>
  result.fixtures.find(({ id }) => id === fixtureId)?.slots[index] ?? null;

describe("moveGarment", () => {
  it("moves a garment to an empty slot of the same fixture and leaves the source empty", () => {
    const before = project(rail("r", [coat, null, null, null]));
    const after = moveGarment(
      before,
      { fixtureId: "r", slotIndex: 0 },
      { fixtureId: "r", slotIndex: 2 },
    );
    expect(after.fixtures[0]?.slots).toEqual([null, null, coat, null]);
    expect(before.fixtures[0]?.slots).toEqual([coat, null, null, null]);
  });

  it("swaps with an occupied target, so no garment is lost", () => {
    const after = moveGarment(
      project(rail("r", [coat, knit, null, null])),
      { fixtureId: "r", slotIndex: 0 },
      { fixtureId: "r", slotIndex: 1 },
    );
    expect(after.fixtures[0]?.slots).toEqual([knit, coat, null, null]);
  });

  it("moves between fixtures and keeps the other fixtures as they were", () => {
    const other = rail("other", [knit, null, null, null]);
    const before = project(
      rail("a", [coat, null, null, null]),
      rail("b", [null, null, null, null]),
      other,
    );
    const after = moveGarment(
      before,
      { fixtureId: "a", slotIndex: 0 },
      { fixtureId: "b", slotIndex: 3 },
    );
    expect(slotOf(after, "a", 0)).toBeNull();
    expect(slotOf(after, "b", 3)).toEqual(coat);
    expect(after.fixtures[2]).toBe(before.fixtures[2]);
  });

  it("swaps between fixtures", () => {
    const after = moveGarment(
      project(
        rail("a", [coat, null, null, null]),
        rail("b", [null, knit, null, null]),
      ),
      { fixtureId: "a", slotIndex: 0 },
      { fixtureId: "b", slotIndex: 1 },
    );
    expect(slotOf(after, "a", 0)).toEqual(knit);
    expect(slotOf(after, "b", 1)).toEqual(coat);
  });

  it("gives a display the target does not allow the type's first display with quantity 1", () => {
    const stack = placement({
      productId: "maxmara-knit",
      display: "folded_stack",
      quantity: 4,
    });
    const before = project(
      rail("r", [coat, null, null, null]),
      table("t", [stack, null, null]),
    );
    const onTable = moveGarment(
      before,
      { fixtureId: "r", slotIndex: 0 },
      { fixtureId: "t", slotIndex: 1 },
    );
    expect(slotOf(onTable, "t", 1)).toEqual({
      productId: "maxmara-icon-coat",
      display: "folded_single",
      quantity: 1,
    });
    // A swap adapts both: the stack lands on the rail as a hanging garment.
    const swapped = moveGarment(
      before,
      { fixtureId: "t", slotIndex: 0 },
      { fixtureId: "r", slotIndex: 0 },
    );
    expect(slotOf(swapped, "r", 0)).toEqual({
      productId: "maxmara-knit",
      display: "hanging_front",
      quantity: 3,
    });
    expect(slotOf(swapped, "t", 0)).toEqual({
      productId: "maxmara-icon-coat",
      display: "folded_single",
      quantity: 1,
    });
  });

  it("keeps a hanging piece's quantity from rail to rail and gives 1 on a table", () => {
    const three = placement({ quantity: 3 });
    const before = project(
      rail("a", [three, null, null, null]),
      rail("b", [null, null, null, null]),
      table("t", [null, null, null]),
    );
    const onRail = moveGarment(
      before,
      { fixtureId: "a", slotIndex: 0 },
      { fixtureId: "b", slotIndex: 2 },
    );
    expect(slotOf(onRail, "b", 2)).toEqual(three);
    const onTable = moveGarment(
      before,
      { fixtureId: "a", slotIndex: 0 },
      { fixtureId: "t", slotIndex: 1 },
    );
    expect(slotOf(onTable, "t", 1)).toEqual({
      productId: "maxmara-icon-coat",
      display: "folded_single",
      quantity: 1,
    });
  });

  it("keeps a stack's quantity where the display is allowed", () => {
    const stack = placement({
      productId: "maxmara-knit",
      display: "folded_stack",
      quantity: 4,
    });
    const after = moveGarment(
      project(table("t", [stack, null, null])),
      { fixtureId: "t", slotIndex: 0 },
      { fixtureId: "t", slotIndex: 2 },
    );
    expect(slotOf(after, "t", 2)).toEqual(stack);
  });

  it("returns the project itself for the same slot, an empty source and unknown slots", () => {
    const before = project(
      rail("r", [coat, null, null, null]),
      emptyRail({ id: "empty" }),
    );
    expect(moveGarment(before, at("r", 0), at("r", 0))).toBe(before);
    expect(moveGarment(before, at("r", 1), at("r", 2))).toBe(before);
    expect(moveGarment(before, at("r", 0), at("r", 9))).toBe(before);
    expect(moveGarment(before, at("r", 0), at("r", 0.5))).toBe(before);
    expect(moveGarment(before, at("nope", 0), at("r", 1))).toBe(before);
    expect(moveGarment(before, at("r", 0), at("nope", 1))).toBe(before);
  });
});

describe("moveGarment with a mannequin", () => {
  const worn = placement({ productId: "maxmara-knit", display: "worn" });

  it("dresses the mannequin in a garment that is not worn yet, as the first display of its type", () => {
    const after = moveGarment(
      project(
        rail("r", [coat, null, null, null]),
        mannequin("m", [null, null]),
      ),
      at("r", 0),
      at("m", 0),
    );
    expect(slotOf(after, "m", 0)).toEqual({
      productId: "maxmara-icon-coat",
      display: "worn",
      quantity: 1,
    });
    expect(slotOf(after, "r", 0)).toBeNull();
  });

  it("takes a worn garment off the mannequin onto a rail, which hangs it", () => {
    const after = moveGarment(
      project(
        rail("r", [null, null, null, null]),
        mannequin("m", [worn, null]),
      ),
      at("m", 0),
      at("r", 2),
    );
    expect(slotOf(after, "r", 2)).toEqual({
      productId: "maxmara-knit",
      display: "hanging_front",
      quantity: 3,
    });
    expect(slotOf(after, "m", 0)).toBeNull();
  });

  it("swaps a rail's garment with a worn one: each gets the display of its new slot", () => {
    const after = moveGarment(
      project(
        rail("r", [coat, null, null, null]),
        mannequin("m", [worn, null]),
      ),
      at("m", 0),
      at("r", 0),
    );
    expect(slotOf(after, "r", 0)).toEqual({
      productId: "maxmara-knit",
      display: "hanging_front",
      quantity: 3,
    });
    expect(slotOf(after, "m", 0)).toEqual({
      productId: "maxmara-icon-coat",
      display: "worn",
      quantity: 1,
    });
  });

  it("moves trousers from a rail to the bottom slot and back off it", () => {
    const hung = placement({
      productId: "maxmara-trousers",
      display: "hanging_front",
    });
    const onBottom = moveGarment(
      project(
        rail("r", [hung, null, null, null]),
        mannequin("m", [null, null]),
      ),
      at("r", 0),
      at("m", 1),
    );
    expect(slotOf(onBottom, "m", 1)?.productId).toBe("maxmara-trousers");
    expect(slotOf(onBottom, "r", 0)).toBeNull();
  });

  it("returns the project itself when the target slot does not take the garment", () => {
    const trousers = placement({
      productId: "maxmara-trousers",
      display: "worn",
    });
    const hung = placement({
      productId: "maxmara-trousers",
      display: "hanging_front",
    });
    const top = project(
      rail("r", [coat, hung, null, null]),
      mannequin("m", [null, null]),
    );
    expect(moveGarment(top, at("r", 0), at("m", 1))).toBe(top);
    expect(moveGarment(top, at("r", 1), at("m", 0))).toBe(top);
    // Between the mannequin's own slots a top and trousers would both land wrong.
    const dressed = project(mannequin("m", [worn, trousers]));
    expect(moveGarment(dressed, at("m", 0), at("m", 1))).toBe(dressed);
    const half = project(mannequin("m", [worn, null]));
    expect(moveGarment(half, at("m", 0), at("m", 1))).toBe(half);
  });

  it("returns the project itself when the garment it would swap back does not fit the source", () => {
    const trousers = placement({
      productId: "maxmara-trousers",
      display: "worn",
    });
    // The trousers may hang on the rail, but the coat there would have to take their bottom slot.
    const before = project(
      rail("r", [coat, null, null, null]),
      mannequin("m", [null, trousers]),
    );
    expect(moveGarment(before, at("m", 1), at("r", 0))).toBe(before);
  });
});

describe("moveRefusal", () => {
  const hung = placement({
    productId: "maxmara-trousers",
    display: "hanging_front",
  });
  const trousers = placement({
    productId: "maxmara-trousers",
    display: "worn",
  });

  it("names the garment and the rule when the target slot does not take it", () => {
    const before = project(
      rail("r", [coat, hung, null, null]),
      mannequin("m", [null, null]),
    );
    expect(moveRefusal(before, at("r", 1), at("m", 0))).toEqual({
      productId: "maxmara-trousers",
      refusal: "bottomOnTop",
    });
    expect(moveRefusal(before, at("r", 0), at("m", 1))).toEqual({
      productId: "maxmara-icon-coat",
      refusal: "topOnBottom",
    });
  });

  it("names the displaced garment when it does not fit the source slot", () => {
    const before = project(
      rail("r", [coat, null, null, null]),
      mannequin("m", [null, trousers]),
    );
    expect(moveRefusal(before, at("m", 1), at("r", 0))).toEqual({
      productId: "maxmara-icon-coat",
      refusal: "topOnBottom",
    });
  });

  it("gives null for a move the slots take and for a move that is not one", () => {
    const before = project(
      rail("r", [coat, hung, null, null]),
      mannequin("m", [null, null]),
    );
    expect(moveRefusal(before, at("r", 0), at("m", 0))).toBeNull();
    expect(moveRefusal(before, at("r", 1), at("m", 1))).toBeNull();
    expect(moveRefusal(before, at("r", 2), at("m", 0))).toBeNull();
    expect(moveRefusal(before, at("x", 0), at("m", 0))).toBeNull();
  });
});

describe("moveGarment with slots that are not there", () => {
  it("returns the project itself for index -1, on either side", () => {
    const before = project(rail("r", [coat, null, null, null]));
    expect(moveGarment(before, at("r", -1), at("r", 1))).toBe(before);
    expect(moveGarment(before, at("r", 0), at("r", -1))).toBe(before);
  });

  it("returns the project itself for a fixture without slots, on either side", () => {
    const before = project(rail("r", [coat, null, null, null]), cabinet("c"));
    expect(moveGarment(before, at("r", 0), at("c", 0))).toBe(before);
    expect(moveGarment(before, at("c", 0), at("r", 1))).toBe(before);
    expect(moveGarment(before, at("c", 0), at("c", 0))).toBe(before);
  });
});

describe("fitPlacement", () => {
  it("returns an allowed placement as it is", () => {
    expect(fitPlacement(coat, "rail")).toBe(coat);
  });

  it("falls back to the first display of the type", () => {
    expect(fitPlacement(coat, "mannequin")).toEqual({
      productId: "maxmara-icon-coat",
      display: "worn",
      quantity: 1,
    });
  });
});

const stack = (quantity: number, productId = "maxmara-knit") =>
  placement({ productId, display: "folded_stack", quantity });

describe("mergeStacks", () => {
  it("puts the whole moving stack on the target when it fits", () => {
    expect(mergeStacks(stack(2), stack(3))).toEqual({
      kind: "merged",
      target: stack(5),
      rest: null,
    });
  });

  it("moves what fits and leaves a rest of two or more", () => {
    expect(mergeStacks(stack(5), stack(3))).toEqual({
      kind: "merged",
      target: stack(6),
      rest: stack(2),
    });
  });

  it("moves one piece less than fits when the rest would be a single piece", () => {
    expect(mergeStacks(stack(4), stack(3))).toEqual({
      kind: "merged",
      target: stack(5),
      rest: stack(2),
    });
  });

  it("moves nothing onto a full stack, nor when the only room would leave a single piece", () => {
    expect(mergeStacks(stack(3), stack(6))).toEqual({ kind: "full" });
    expect(mergeStacks(stack(2), stack(5))).toEqual({ kind: "full" });
  });

  it("is not a merge for another product or for a display that is not a stack", () => {
    expect(mergeStacks(stack(2), stack(3, "maxmara-icon-coat"))).toBeNull();
    expect(
      mergeStacks(stack(2), placement({ productId: "maxmara-knit" })),
    ).toBeNull();
    expect(
      mergeStacks(placement({ productId: "maxmara-knit" }), stack(3)),
    ).toBeNull();
  });
});

describe("moveGarment with two stacks", () => {
  const move = (before: Project, fromSlot: number, toSlot: number): Project =>
    moveGarment(before, at("t", fromSlot), at("t", toSlot));

  it("merges a stack into one of the same product and empties the source", () => {
    const before = project(table("t", [stack(2), stack(3)]));
    const after = move(before, 0, 1);
    expect(after.fixtures[0]?.slots).toEqual([null, stack(5)]);
    expect(before.fixtures[0]?.slots).toEqual([stack(2), stack(3)]);
  });

  it("leaves the rest in the source when the target is nearly full", () => {
    const after = move(project(table("t", [stack(4), stack(3)])), 0, 1);
    expect(after.fixtures[0]?.slots).toEqual([stack(2), stack(5)]);
  });

  it("merges across fixtures", () => {
    const after = moveGarment(
      project(table("a", [stack(3)]), table("b", [stack(2)])),
      at("a", 0),
      at("b", 0),
    );
    expect(slotOf(after, "a", 0)).toBeNull();
    expect(slotOf(after, "b", 0)).toEqual(stack(5));
  });

  it("returns the project itself when the target has no room", () => {
    const full = project(table("t", [stack(3), stack(6)]));
    expect(move(full, 0, 1)).toBe(full);
    const one = project(table("t", [stack(2), stack(5)]));
    expect(move(one, 0, 1)).toBe(one);
  });

  it("is no slot refusal when the target is full", () => {
    const full = project(table("t", [stack(3), stack(6)]));
    expect(moveRefusal(full, at("t", 0), at("t", 1))).toBeNull();
  });

  it("still swaps stacks of different products", () => {
    const coats = stack(2, "maxmara-icon-coat");
    const after = move(project(table("t", [stack(3), coats])), 0, 1);
    expect(after.fixtures[0]?.slots).toEqual([coats, stack(3)]);
  });

  it("still swaps a stack with the same product hanging, or shown in another display", () => {
    const single = placement({
      productId: "maxmara-knit",
      display: "folded_single",
    });
    const swapped = move(project(table("t", [stack(3), single])), 0, 1);
    expect(swapped.fixtures[0]?.slots).toEqual([single, stack(3)]);
    const hanging = placement({
      productId: "maxmara-knit",
      display: "hanging_side",
    });
    const onRail = moveGarment(
      project(table("t", [stack(3)]), rail("r", [hanging, null, null, null])),
      at("t", 0),
      at("r", 0),
    );
    expect(slotOf(onRail, "t", 0)).toEqual(
      placement({ productId: "maxmara-knit", display: "folded_single" }),
    );
    expect(slotOf(onRail, "r", 0)).toEqual(
      placement({
        productId: "maxmara-knit",
        display: "hanging_front",
        quantity: 3,
      }),
    );
  });
});
