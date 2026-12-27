import { createFixture, resizeFixture, type Fixture } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import type { ArrangedPlacement } from "../src/wall/arrange.ts";
import { SPREAD_REASON, spreadRails } from "../src/wall/arrange-spread.ts";

const railOf = (columns: 2 | 4 | 6, id = "rail"): Fixture =>
  resizeFixture(
    createFixture({ id, type: "rail", origin: "added", x: 0.1, width: 0.4 }),
    columns,
  );
const table: Fixture = createFixture({
  id: "table",
  type: "table",
  origin: "added",
  x: 0.6,
  width: 0.3,
});

const piece = (
  name: string,
  slotIndex: number,
  extra: Partial<ArrangedPlacement> = {},
): ArrangedPlacement => ({
  fixtureId: "rail",
  slotIndex,
  productId: name,
  display: slotIndex === 0 ? "hanging_front" : "hanging_side",
  quantity: 3,
  reason: `Grund ${name}.`,
  ...extra,
});

/** The product names of a rail's sections, `-` for an empty one. */
const names = (
  placements: readonly ArrangedPlacement[],
  sections: number,
  fixtureId = "rail",
): string[] =>
  Array.from({ length: sections }, (_, slotIndex) => {
    const found = placements.find(
      (p) => p.fixtureId === fixtureId && p.slotIndex === slotIndex,
    );
    return found === undefined ? "-" : found.productId;
  });

const spreadOf = (
  layout: readonly (string | null)[],
  fixture: Fixture = railOf(4),
): ArrangedPlacement[] =>
  spreadRails(
    [fixture],
    layout.flatMap((name, slotIndex) =>
      name === null ? [] : [piece(name, slotIndex)],
    ),
  );

describe("spreadRails", () => {
  it.each([
    [
      ["A", "B", null, null],
      ["A", "A", "B", "B"],
    ],
    [
      ["A", "B", "C", null],
      ["A", "A", "B", "C"],
    ],
    [
      [null, "A", null, "B"],
      ["A", "A", "B", "B"],
    ],
    [
      ["A", null, null, null],
      ["A", "A", "A", "A"],
    ],
  ])("turns %j into %j on a rail of four", (layout, expected) => {
    expect(names(spreadOf(layout), 4)).toEqual(expected);
  });

  it("leaves a full rail as it is, the same list", () => {
    const full = ["A", "B", "C", "D"].map((name, index) => piece(name, index));
    const result = spreadRails([railOf(4)], full);
    expect(result).toEqual(full);
  });

  it("leaves an empty rail empty", () => {
    expect(spreadRails([railOf(4)], [])).toEqual([]);
  });

  it("spreads a rail of two and a rail of six", () => {
    expect(names(spreadOf(["A", null], railOf(2)), 2)).toEqual(["A", "A"]);
    expect(
      names(spreadOf(["A", "B", null, null, null, null], railOf(6)), 6),
    ).toEqual(["A", "A", "A", "B", "B", "B"]);
  });

  it("carries the first section of a piece whole and repeats the rest", () => {
    const result = spreadOf(["A", "B", null, null]);
    expect(result[0]).toEqual(piece("A", 0));
    expect(result[2]).toEqual(piece("B", 2));
    expect(result[1]?.reason).toBe(SPREAD_REASON);
    // The model's own B sat on slot 1 and now sits on the first section that takes it.
    expect(result.find((p) => p.productId === "B")).toMatchObject({
      slotIndex: 2,
      display: "hanging_side",
      reason: "Grund B.",
    });
  });

  it("hangs a repeat of a front piece sideways, keeps the quantity and says why", () => {
    const [first, second] = spreadOf(["A", null, null, null]);
    expect(first).toMatchObject({
      display: "hanging_front",
      reason: "Grund A.",
    });
    expect(second).toEqual({
      fixtureId: "rail",
      slotIndex: 1,
      productId: "A",
      display: "hanging_side",
      quantity: 3,
      reason: SPREAD_REASON,
    });
  });

  it("keeps the display of a repeat of a side piece", () => {
    const result = spreadRails([railOf(4)], [piece("A", 1)]);
    expect(result.every((p) => p.productId === "A")).toBe(true);
    expect(result[0]?.display).toBe("hanging_side");
  });

  it("touches no other kind of fixture and keeps the order of the answer", () => {
    const stack: ArrangedPlacement = {
      fixtureId: "table",
      slotIndex: 0,
      productId: "K",
      display: "folded_stack",
      quantity: 3,
      reason: "Stapel.",
    };
    const result = spreadRails(
      [railOf(4), table],
      [stack, piece("A", 0), piece("B", 1)],
    );
    expect(result[0]).toBe(stack);
    expect(names(result, 4)).toEqual(["A", "A", "B", "B"]);
    expect(result).toHaveLength(5);
  });

  it("leaves the input alone and spreads each rail on its own", () => {
    const input = Object.freeze([
      Object.freeze(piece("A", 0)),
      Object.freeze(piece("X", 0, { fixtureId: "rail-2" })),
      Object.freeze(piece("Y", 1, { fixtureId: "rail-2" })),
    ]);
    const result = spreadRails([railOf(4), railOf(2, "rail-2")], input);
    expect(names(result, 4)).toEqual(["A", "A", "A", "A"]);
    expect(names(result, 2, "rail-2")).toEqual(["X", "Y"]);
    expect(input).toHaveLength(3);
  });
});
