import {
  createFixture,
  createProject,
  placeProduct,
  type Fixture,
  type SlotRef,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  firstEmptySlot,
  firstFreeSlotFor,
  isUndressed,
  slotAfterPlacing,
  tagSelection,
  undressedCount,
  undressedHint,
} from "../../src/wall/step2/dressing.ts";
import { overviewRows, tagText } from "../../src/wall/step2/labels.ts";

const at = (fixtureId: string, slotIndex: number): SlotRef => ({
  fixtureId,
  slotIndex,
});
const mannequin = (origin: "added" | "detected" = "added"): Fixture =>
  createFixture({ id: "m", type: "mannequin", origin, x: 0.2, width: 0.1 });
const rail = (): Fixture =>
  createFixture({ id: "r", type: "rail", origin: "added", x: 0.5, width: 0.3 });

/** A top on the mannequin's Oberteil, or trousers on its Unterteil. */
const dressed = (slot: number): Fixture =>
  placeProduct(
    mannequin(),
    slot,
    slot === 0 ? "boss-suede-jacket" : "boss-trousers",
  );

describe("an undressed mannequin", () => {
  it("is a mannequin with no item in any slot", () => {
    expect(isUndressed(mannequin())).toBe(true);
    expect(isUndressed(dressed(0))).toBe(false);
    expect(isUndressed(dressed(1))).toBe(false);
    expect(isUndressed(rail())).toBe(false);
  });

  it("is counted and said in the singular and the plural", () => {
    expect(undressedCount([mannequin(), dressed(0), rail()])).toBe(1);
    expect(undressedHint(0)).toBeNull();
    expect(undressedHint(1)).toBe("1 Schaufensterpuppe ist noch unbekleidet.");
    expect(undressedHint(2)).toBe(
      "2 Schaufensterpuppen sind noch unbekleidet.",
    );
  });

  it("is told in its tag, without the detected origin", () => {
    expect(tagText(mannequin())).toBe("Schaufensterpuppe · unbekleidet");
    expect(tagText(mannequin("detected"))).toBe(
      "Schaufensterpuppe · unbekleidet",
    );
    expect(tagText(dressed(0))).toBe("Schaufensterpuppe");
    expect(tagText(rail())).toBe("Kleiderstange");
  });

  it("has a row in the overview that selects its first slot", () => {
    const rows = overviewRows(
      { ...createProject("p"), fixtures: [mannequin(), rail()] },
      [],
    );
    expect(rows).toEqual([
      {
        fixtureId: "m",
        slotIndex: 0,
        title: "Schaufensterpuppe · noch unbekleidet",
        detail: "Antippen, dann ein Teil aus der Kollektion wählen",
      },
    ]);
  });
});

describe("a half-dressed mannequin in the overview", () => {
  const rowsOf = (fixture: Fixture): ReturnType<typeof overviewRows> =>
    overviewRows({ ...createProject("p"), fixtures: [fixture] }, []);

  it("keeps its placement and names the slot that is still empty", () => {
    const rows = rowsOf(dressed(0));
    expect(rows.map((row) => [row.slotIndex, row.title])).toEqual([
      [0, "boss-suede-jacket · Angezogen"],
      [1, "Schaufensterpuppe · Unterteil fehlt noch"],
    ]);
    expect(rowsOf(dressed(1)).map((row) => [row.slotIndex, row.title])).toEqual(
      [
        [0, "Schaufensterpuppe · Oberteil fehlt noch"],
        [1, "boss-trousers · Angezogen"],
      ],
    );
  });

  it("has no extra row once both slots are filled, and none on other fixtures", () => {
    const both = placeProduct(dressed(0), 1, "boss-trousers");
    expect(rowsOf(both)).toHaveLength(2);
    expect(rowsOf(placeProduct(rail(), 0, "boss-suede-jacket"))).toHaveLength(
      1,
    );
  });
});

describe("firstFreeSlotFor", () => {
  const fullRail = (): Fixture =>
    [0, 1, 2, 3].reduce(
      (fixture, slot) => placeProduct(fixture, slot, "boss-suede-jacket"),
      rail(),
    );

  it("takes the first empty slot that takes the product, fixtures and slots in order", () => {
    expect(
      firstFreeSlotFor([rail(), mannequin()], "boss-suede-jacket"),
    ).toEqual(at("r", 0));
    expect(
      firstFreeSlotFor([fullRail(), mannequin()], "boss-suede-jacket"),
    ).toEqual(at("m", 0));
    // Trousers do not go on a mannequin's top.
    expect(
      firstFreeSlotFor([fullRail(), mannequin()], "boss-trousers"),
    ).toEqual(at("m", 1));
  });

  it("finds nothing on a full wall or without fixtures", () => {
    expect(firstFreeSlotFor([], "boss-suede-jacket")).toBeNull();
    const both = placeProduct(dressed(0), 1, "boss-trousers");
    expect(firstFreeSlotFor([both], "boss-suede-jacket")).toBeNull();
    expect(
      firstFreeSlotFor([fullRail(), both], "boss-suede-jacket"),
    ).toBeNull();
  });
});

describe("which slot is selected next", () => {
  it("finds the first empty slot of a mannequin only", () => {
    expect(firstEmptySlot(mannequin())).toBe(0);
    expect(firstEmptySlot(dressed(0))).toBe(1);
    expect(firstEmptySlot(dressed(1))).toBe(0);
    expect(
      firstEmptySlot(placeProduct(dressed(0), 1, "boss-trousers")),
    ).toBeNull();
    expect(firstEmptySlot(rail())).toBeNull();
  });

  it("moves on to the other empty slot after dressing one", () => {
    expect(slotAfterPlacing([dressed(0)], at("m", 0), true)).toEqual(
      at("m", 1),
    );
    expect(slotAfterPlacing([dressed(1)], at("m", 1), true)).toEqual(
      at("m", 0),
    );
  });

  it("stays on the slot when the placement replaced a product", () => {
    expect(slotAfterPlacing([dressed(0)], at("m", 0), false)).toEqual(
      at("m", 0),
    );
    expect(slotAfterPlacing([dressed(1)], at("m", 1), false)).toEqual(
      at("m", 1),
    );
  });

  it("stays where it is when nothing is empty anywhere", () => {
    const both = placeProduct(dressed(0), 1, "boss-trousers");
    expect(slotAfterPlacing([both], at("m", 1), true)).toEqual(at("m", 1));
    expect(slotAfterPlacing([both], at("m", 0), true)).toEqual(at("m", 0));
  });

  it("moves along a rail to the next empty slot, wrapping, then on to the next fixture", () => {
    const first = placeProduct(rail(), 0, "boss-suede-jacket");
    expect(slotAfterPlacing([first], at("r", 0), true)).toEqual(at("r", 1));
    // Slot 0 is filled and slot 1 is the last one filled: the wrap finds slot 2 first.
    const wrapped = placeProduct(
      placeProduct(
        placeProduct(rail(), 3, "boss-suede-jacket"),
        1,
        "boss-suede-jacket",
      ),
      0,
      "boss-suede-jacket",
    );
    expect(slotAfterPlacing([wrapped], at("r", 3), true)).toEqual(at("r", 2));
    const full = [0, 1, 2, 3].reduce(
      (fixture, slot) => placeProduct(fixture, slot, "boss-suede-jacket"),
      rail(),
    );
    expect(slotAfterPlacing([full, mannequin()], at("r", 3), true)).toEqual(
      at("m", 0),
    );
    expect(slotAfterPlacing([mannequin(), full], at("r", 3), true)).toEqual(
      at("m", 0),
    );
  });

  it("selects an empty slot when a mannequin's tag is pressed, the fixture otherwise", () => {
    expect(tagSelection(mannequin())).toEqual({ fixtureId: "m", slotIndex: 0 });
    expect(tagSelection(dressed(0))).toEqual({ fixtureId: "m", slotIndex: 1 });
    expect(tagSelection(placeProduct(dressed(0), 1, "boss-trousers"))).toEqual({
      fixtureId: "m",
      slotIndex: null,
    });
    expect(tagSelection(rail())).toEqual({ fixtureId: "r", slotIndex: null });
  });
});
