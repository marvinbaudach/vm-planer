import {
  createFixture,
  placeProduct,
  setDisplay,
  type Fixture,
} from "@vm-planner/wall";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inEnglish } from "./english.ts";
import { germanIn } from "./no-german.ts";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-english-bar";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

inEnglish();

const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup();

const detectedRail = (): Fixture =>
  placeProduct(
    createFixture({
      id: "det-rail",
      type: "rail",
      origin: "detected",
      x: 0.2,
      width: 0.3,
    }),
    0,
    "boss-suede-jacket",
  );

const addedTable = (): Fixture =>
  setDisplay(
    placeProduct(
      createFixture({
        id: "table-1",
        type: "table",
        origin: "added",
        x: 0.55,
        width: 0.3,
      }),
      0,
      "boss-knit-polo",
    ),
    0,
    "folded_stack",
  );

const mannequin = (): Fixture =>
  createFixture({
    id: "man-1",
    type: "mannequin",
    origin: "added",
    x: 0.1,
    width: 0.05,
  });

const mount = (fixtures: readonly Fixture[]): Promise<Step2> =>
  mountStep2({ fixtures: [...fixtures] });

const bar = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>("[data-selection-bar]");
  if (found === null) {
    throw new Error("no bar");
  }
  return found;
};

const click = async (name: string | RegExp): Promise<void> => {
  await user().click(inMain().getByRole("button", { name }));
};

describe("the selection bar in English", () => {
  it("tells the user to add a fixture when there is none", async () => {
    await mount([]);
    expect(
      inMain().getByText(
        "No fixture yet. Choose one on the right under “Add fixtures”.",
      ),
    ).toBeTruthy();
    expect(germanIn(bar())).toEqual([]);
  });

  it("tells the user to pick something when nothing is selected", async () => {
    await mount([detectedRail()]);
    expect(
      inMain().getByText(
        "Click a fixture or a position in the sketch. A fixture can be dragged by its name and resized in width and height by its handles.",
      ),
    ).toBeTruthy();
    expect(inMain().getByRole("button", { name: "Undo" })).toBeTruthy();
    expect(inMain().getByRole("button", { name: "Redo" })).toBeTruthy();
    expect(germanIn(bar())).toEqual([]);
  });

  it("names the groups and buttons of a selected fixture", async () => {
    await mount([addedTable()]);
    await click("Table");
    for (const name of ["Move", "Width", "Height", "Depth"]) {
      expect(inMain().getByRole("group", { name })).toBeTruthy();
    }
    for (const name of [
      "Move left",
      "Move right",
      "Narrower",
      "Wider",
      "Taller",
      "Shorter",
      "On the wall",
      "In front",
      "Delete",
    ]) {
      expect(inMain().getByRole("button", { name })).toBeTruthy();
    }
    expect(
      inMain()
        .getByRole("button", { name: "On the wall" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(germanIn(bar())).toEqual([]);
  });

  it("names the colour choices of an added table", async () => {
    await mount([addedTable()]);
    await click("Table");
    const colours = inMain().getByRole("radiogroup", { name: "Colour" });
    expect(
      within(colours).getByRole("radio", { name: "Not specified" }),
    ).toBeTruthy();
    expect(within(colours).getByRole("radio", { name: "Oak" })).toBeTruthy();
  });

  it("names a selected slot, its displays, count and the way to clear it", async () => {
    await mount([addedTable()]);
    await click("Table, Position 1: Lancione polo sweater");
    const row = bar();
    expect(within(row).getByText("Position 1")).toBeTruthy();
    expect(within(row).getByText("Lancione polo sweater")).toBeTruthy();
    expect(
      within(row).getByRole("button", { name: "Folded, stacked" }),
    ).toBeTruthy();
    expect(within(row).getByText("3 pieces")).toBeTruthy();
    expect(
      within(row).getByRole("button", { name: "One piece fewer" }),
    ).toBeTruthy();
    expect(
      within(row).getByRole("button", { name: "One piece more" }),
    ).toBeTruthy();
    expect(
      within(row).getByRole("button", { name: "Clear position" }),
    ).toBeTruthy();
    // The pill in the sketch has its own pair of buttons.
    expect(
      inMain().getAllByRole("button", { name: "One piece more" }),
    ).toHaveLength(2);
    expect(germanIn(screen.getByRole("main"))).toEqual([]);
  });

  it("says a selected empty slot is empty", async () => {
    await mount([detectedRail()]);
    await click("Rail, Section 2: empty");
    expect(
      inMain().getByText(
        "Empty. Choose a product from the collection on the right.",
      ),
    ).toBeTruthy();
  });

  it("says how to dress an undressed mannequin", async () => {
    await mount([mannequin()]);
    await click("Mannequin · undressed");
    expect(
      inMain().getByText(
        "Dress the mannequin: drag a piece from the collection onto the top or the bottom, or click it.",
      ),
    ).toBeTruthy();
    expect(germanIn(screen.getByRole("main"))).toEqual([]);
  });
});

describe("the sketch's tags and slots in English", () => {
  it("names the tags and slots in English and gives the tag a drag title", async () => {
    await mount([detectedRail(), addedTable()]);
    const tag = inMain().getByRole("button", { name: "Rail" });
    expect(tag.getAttribute("title")).toBe("Drag to move the fixture");
    expect(
      inMain().getByRole("button", {
        name: "Rail, Section 1: Malbano suede jacket",
      }),
    ).toBeTruthy();
    expect(inMain().getByRole("button", { name: "Table" })).toBeTruthy();
    expect(germanIn(screen.getByRole("main"))).toEqual([]);
  });

  it("names the cross that removes a piece and clears the slot", async () => {
    const step2 = await mount([detectedRail()]);
    const remove = inMain().getByRole("button", {
      name: "Remove Malbano suede jacket from Rail, Section 1",
    });
    await user().click(remove);
    expect(step2.store.getState().project.fixtures[0]?.slots[0]).toBeNull();
  });
});
