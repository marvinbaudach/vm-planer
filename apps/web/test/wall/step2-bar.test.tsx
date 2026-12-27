import {
  createFixture,
  placeProduct,
  setDisplay,
  type Fixture,
} from "@vm-planner/wall";
import { cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  withDrawnBox,
  fixtureBox,
  type Box,
} from "../../src/wall/step2/geometry.ts";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-bar";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const NO_FIXTURES =
  "Noch kein Möbel. Rechts unter «Möbel hinzufügen» eines wählen.";
const NO_SELECTION =
  "In der Skizze ein Möbel oder einen Platz antippen. Ein Möbel lässt sich an seinem Namen ziehen und an den Griffen in Breite und Höhe ändern.";

const detectedRail = (x = 0.2, width = 0.3): Fixture =>
  placeProduct(
    createFixture({
      id: "det-rail",
      type: "rail",
      origin: "detected",
      x,
      width,
    }),
    0,
    "boss-suede-jacket",
  );

const addedShelf = (): Fixture =>
  createFixture({
    id: "shelf-1",
    type: "shelf",
    origin: "added",
    x: 0.5,
    width: 0.2,
  });

const addedTable = (): Fixture =>
  createFixture({
    id: "table-1",
    type: "table",
    origin: "added",
    x: 0.5,
    width: 0.3,
  });

const stackedTable = (): Fixture =>
  setDisplay(
    placeProduct(addedTable(), 0, "boss-knit-polo"),
    0,
    "folded_stack",
  );

const mount = (fixtures: readonly Fixture[]): Promise<Step2> =>
  mountStep2({ fixtures: [...fixtures] });

/** The bar is the block under the stage: the element that holds the "Tiefe" group's parent. */
const bar = (): HTMLElement => {
  const group = inMain().getByRole("group", { name: "Tiefe" });
  const row = group.parentElement?.parentElement;
  if (row === null || row === undefined) {
    throw new Error("no bar");
  }
  return row;
};

const click = async (name: string | RegExp): Promise<void> => {
  await userEvent.setup().click(inMain().getByRole("button", { name }));
};

const disabled = (name: string): boolean =>
  inMain().getByRole<HTMLButtonElement>("button", { name }).disabled;

const queryButton = (name: string): HTMLElement | null =>
  inMain().queryByRole("button", { name });

const selectTag = (name: string): Promise<void> => click(name);

describe("selection bar: its three states", () => {
  it("tells the user to add a fixture when there is none", async () => {
    await mount([]);
    expect(inMain().getByText(NO_FIXTURES)).toBeTruthy();
    expect(inMain().queryByText(NO_SELECTION)).toBeNull();
  });

  it("tells the user to pick something when nothing is selected", async () => {
    await mount([detectedRail()]);
    expect(inMain().getByText(NO_SELECTION)).toBeTruthy();
    expect(inMain().queryByRole("group", { name: "Tiefe" })).toBeNull();
  });

  it("shows the fixture row for a fixture and the slot row under it for a slot", async () => {
    await mount([detectedRail()]);
    await selectTag("Kleiderstange");
    const main = inMain();
    expect(main.queryByText(NO_SELECTION)).toBeNull();
    expect(
      main.getByRole("button", { name: "Nach links schieben" }),
    ).toBeTruthy();
    expect(main.queryByText("Abschnitt 1")).toBeNull();
    await click("Kleiderstange, Abschnitt 1: Veloursjacke Malbano");
    expect(main.getByText("Abschnitt 1")).toBeTruthy();
    expect(main.getByRole("button", { name: "Platz leeren" })).toBeTruthy();
    // The fixture name is repeated in the control row.
    expect(within(bar()).getByText("Kleiderstange")).toBeTruthy();
    for (const name of ["Position", "Breite", "Höhe", "Tiefe"]) {
      expect(main.getByRole("group", { name })).toBeTruthy();
    }
  });

  it("says a selected empty slot is empty", async () => {
    await mount([detectedRail()]);
    await click("Kleiderstange, Abschnitt 2: leer");
    expect(
      inMain().getByText("Leer. Rechts ein Produkt aus der Kollektion wählen."),
    ).toBeTruthy();
    expect(inMain().queryByRole("button", { name: "Platz leeren" })).toBeNull();
  });
});

describe("selection bar: the fixture row", () => {
  it("switches the depth and marks the current one", async () => {
    const { store } = await mount([detectedRail()]);
    await selectTag("Kleiderstange");
    const main = inMain();
    const wall = main.getByRole("button", { name: "An der Wand" });
    const front = main.getByRole("button", { name: "Davor im Raum" });
    expect(wall.getAttribute("aria-pressed")).toBe("true");
    expect(front.getAttribute("aria-pressed")).toBe("false");
    await userEvent.setup().click(front);
    expect(store.getState().project.fixtures[0]?.depth).toBe("front");
    expect(front.getAttribute("aria-pressed")).toBe("true");
    expect(wall.getAttribute("aria-pressed")).toBe("false");
  });

  it("offers Löschen on an added fixture only, and deletes it", async () => {
    const { store } = await mount([detectedRail(), addedShelf()]);
    await selectTag("Kleiderstange");
    expect(inMain().queryByRole("button", { name: "Löschen" })).toBeNull();
    await selectTag("Regal");
    await click("Löschen");
    expect(store.getState().project.fixtures.map(({ id }) => id)).toEqual([
      "det-rail",
    ]);
    expect(inMain().getByText(NO_SELECTION)).toBeTruthy();
  });

  it("moves by 0.04 and disables the arrows at the region's edge", async () => {
    const { store } = await mount([detectedRail(0.04, 0.3)]);
    await selectTag("Kleiderstange");
    await click("Nach links schieben");
    expect(store.getState().project.fixtures[0]?.x).toBeCloseTo(0, 12);
    expect(disabled("Nach links schieben")).toBe(true);
    expect(disabled("Nach rechts schieben")).toBe(false);
    await click("Nach rechts schieben");
    expect(store.getState().project.fixtures[0]?.x).toBeCloseTo(0.04, 12);
  });

  it("disables the left arrow after the last press that reaches the edge", async () => {
    // 0.4 - 10 * 0.04 leaves 4e-17 in floats; the tenth press must still end it.
    await mount([detectedRail(0.4, 0.28)]);
    await selectTag("Kleiderstange");
    for (let press = 0; press < 9; press += 1) {
      await click("Nach links schieben");
    }
    expect(disabled("Nach links schieben")).toBe(false);
    await click("Nach links schieben");
    expect(disabled("Nach links schieben")).toBe(true);
    expect(disabled("Nach rechts schieben")).toBe(false);
  });

  it("disables the right arrow after the last press that reaches the edge", async () => {
    // The 14th press lands 1e-16 short of the edge at 0.59; it must still end it.
    await mount([detectedRail(0.03, 0.41)]);
    await selectTag("Kleiderstange");
    for (let press = 0; press < 13; press += 1) {
      await click("Nach rechts schieben");
    }
    expect(disabled("Nach rechts schieben")).toBe(false);
    await click("Nach rechts schieben");
    expect(disabled("Nach rechts schieben")).toBe(true);
  });

  it("disables the right arrow when the fixture touches the right edge", async () => {
    await mount([detectedRail(0.7, 0.3)]);
    await selectTag("Kleiderstange");
    expect(disabled("Nach rechts schieben")).toBe(true);
    expect(disabled("Nach links schieben")).toBe(false);
  });

  it("changes the slot count with Schmaler and Breiter and disables them at the ends", async () => {
    const { store } = await mount([detectedRail()]);
    await selectTag("Kleiderstange");
    const fixture = (): Fixture => {
      const found = store.getState().project.fixtures[0];
      if (found === undefined) {
        throw new Error("no fixture");
      }
      return found;
    };
    expect(fixture().slots).toHaveLength(4);
    await click("Breiter");
    expect(fixture().slots).toHaveLength(6);
    expect(fixture().width).toBeCloseTo(0.45, 12);
    expect(fixture().x).toBe(0.2);
    expect(disabled("Breiter")).toBe(true);
    expect(disabled("Schmaler")).toBe(false);
    await click("Schmaler");
    await click("Schmaler");
    expect(fixture().slots).toHaveLength(2);
    expect(fixture().width).toBeCloseTo(0.15, 12);
    expect(disabled("Schmaler")).toBe(true);
    expect(disabled("Breiter")).toBe(false);
  });

  it("disables Breiter when the wider fixture would not fit the region", async () => {
    await mount([detectedRail(0, 0.8)]);
    await selectTag("Kleiderstange");
    expect(disabled("Breiter")).toBe(true);
  });

  it("has no width buttons for a mannequin or a cabinet", async () => {
    await mount([
      createFixture({
        id: "m",
        type: "mannequin",
        origin: "added",
        x: 0.5,
        width: 0.1,
      }),
      createFixture({
        id: "c",
        type: "cabinet",
        origin: "detected",
        x: 0,
        width: 0.14,
      }),
    ]);
    await selectTag("Schaufensterpuppe · unbekleidet");
    expect(inMain().queryByRole("button", { name: "Schmaler" })).toBeNull();
    expect(inMain().queryByRole("button", { name: "Breiter" })).toBeNull();
    await selectTag("Schrank");
    expect(inMain().queryByRole("button", { name: "Breiter" })).toBeNull();
    // A cabinet has no slots; its bar is the fixture row alone.
    expect(inMain().getByRole("group", { name: "Tiefe" })).toBeTruthy();
  });
});

describe("selection bar: the group Höhe", () => {
  const boxedRail = (y: number, height: number): Fixture => ({
    ...detectedRail(),
    y,
    height,
  });
  const box = (store: Step2["store"]): { y?: number; height?: number } => ({
    ...(store.getState().project.fixtures[0] ?? {}),
  });

  it("sits in its own group with the two height buttons", async () => {
    await mount([detectedRail()]);
    await selectTag("Kleiderstange");
    const group = inMain().getByRole("group", { name: "Höhe" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Höher", "Niedriger"]);
    expect(
      inMain()
        .getByRole("group", { name: "Position" })
        .querySelectorAll("button"),
    ).toHaveLength(4);
  });

  it("moves the box by 0.02 and keeps its height", async () => {
    const { store } = await mount([boxedRail(0.3, 0.4)]);
    await selectTag("Kleiderstange");
    await click("Nach oben schieben");
    expect(box(store).y).toBeCloseTo(0.28, 12);
    await click("Nach unten schieben");
    await click("Nach unten schieben");
    expect(box(store).y).toBeCloseTo(0.32, 12);
    expect(box(store).height).toBe(0.4);
  });

  it("changes the height by 0.02 with the bottom edge kept", async () => {
    const { store } = await mount([boxedRail(0.3, 0.4)]);
    await selectTag("Kleiderstange");
    await click("Höher");
    expect(box(store).height).toBeCloseTo(0.42, 12);
    expect((box(store).y ?? 0) + (box(store).height ?? 0)).toBeCloseTo(0.7, 12);
    await click("Niedriger");
    await click("Niedriger");
    expect(box(store).height).toBeCloseTo(0.38, 12);
  });

  it("shows no ↑ and ↓ for a table, and shows them for a rail on the wall", async () => {
    await mount([addedTable()]);
    await selectTag("Tisch");
    expect(queryButton("Nach oben schieben")).toBeNull();
    expect(queryButton("Nach unten schieben")).toBeNull();
    expect(queryButton("Höher")).not.toBeNull();
    cleanup();
    await mount([boxedRail(0.3, 0.4)]);
    await selectTag("Kleiderstange");
    expect(queryButton("Nach oben schieben")).not.toBeNull();
    expect(queryButton("Nach unten schieben")).not.toBeNull();
  });

  it("starts from today's box on a fixture without one, which already stands on the floor", async () => {
    const { store } = await mount([detectedRail()]);
    await selectTag("Kleiderstange");
    expect(disabled("Nach unten schieben")).toBe(true);
    expect(disabled("Höher")).toBe(false);
    await click("Höher");
    expect(box(store).height).toBeCloseTo(0.49, 12);
    expect((box(store).y ?? 0) + (box(store).height ?? 0)).toBeCloseTo(1, 12);
  });

  describe("on a detected fixture in front without a box", () => {
    const frontRail = (): Fixture => ({ ...detectedRail(), depth: "front" });
    const drawn = (store: Step2["store"]): Box => {
      const fixture = store.getState().project.fixtures[0];
      if (fixture === undefined) {
        throw new Error("no fixture");
      }
      return fixtureBox(fixture);
    };

    it("has no ↑ and ↓, because a fixture in front stands on the floor", async () => {
      await mount([frontRail()]);
      await selectTag("Kleiderstange");
      expect(queryButton("Nach oben schieben")).toBeNull();
      expect(queryButton("Nach unten schieben")).toBeNull();
    });

    it("keeps the drawn height and the bottom edge, the step aside, on Höher", async () => {
      const { store } = await mount([frontRail()]);
      const before = drawn(store);
      await selectTag("Kleiderstange");
      await click("Höher");
      const after = drawn(store);
      expect(after.height).toBeCloseTo(before.height + 0.02, 12);
      expect(after.top + after.height).toBeCloseTo(1, 12);
    });

    it("keeps the bottom edge, the step aside, on Niedriger for a fixture in front", async () => {
      const { store } = await mount([frontRail()]);
      const before = drawn(store);
      await selectTag("Kleiderstange");
      expect(disabled("Niedriger")).toBe(false);
      await click("Niedriger");
      const after = drawn(store);
      expect(after.height).toBeCloseTo(before.height - 0.02, 12);
      expect(after.top + after.height).toBeCloseTo(1, 12);
    });

    it("hands every other fixture back as it is", () => {
      const wall = detectedRail();
      expect(withDrawnBox(wall)).toBe(wall);
      const added = { ...frontRail(), origin: "added" as const };
      expect(withDrawnBox(added)).toBe(added);
      const boxed = { ...frontRail(), y: 0.3, height: 0.4 };
      expect(withDrawnBox(boxed)).toBe(boxed);
    });
  });

  it("disables each button where the rule answers the same fixture", async () => {
    await mount([boxedRail(0, 0.5)]);
    await selectTag("Kleiderstange");
    expect(disabled("Nach oben schieben")).toBe(true);
    expect(disabled("Höher")).toBe(true);
    expect(disabled("Nach unten schieben")).toBe(false);
    expect(disabled("Niedriger")).toBe(false);
  });

  it("disables Niedriger at the least height", async () => {
    await mount([boxedRail(0.3, 0.05)]);
    await selectTag("Kleiderstange");
    expect(disabled("Niedriger")).toBe(true);
  });
});

describe("selection bar: the slot row", () => {
  it("offers only the displays the type allows and switches between them", async () => {
    const { store } = await mount([detectedRail()]);
    await click("Kleiderstange, Abschnitt 1: Veloursjacke Malbano");
    const main = inMain();
    expect(
      main
        .getByRole("button", { name: "Hängend frontal" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      main
        .getByRole("button", { name: "Hängend seitlich" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    for (const name of [
      "Gefaltet einzeln",
      "Gefaltet gestapelt",
      "Liegend ausgebreitet",
      "Angezogen",
    ]) {
      expect(main.queryByRole("button", { name })).toBeNull();
    }
    await click("Hängend seitlich");
    expect(store.getState().project.fixtures[0]?.slots[0]?.display).toBe(
      "hanging_side",
    );
    expect(
      main
        .getByRole("button", { name: "Hängend seitlich" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("offers the three folded displays on a table and Angezogen alone on a mannequin", async () => {
    await mount([
      placeProduct(addedTable(), 0, "boss-knit-polo"),
      placeProduct(
        createFixture({
          id: "m",
          type: "mannequin",
          origin: "added",
          x: 0.1,
          width: 0.1,
        }),
        0,
        "boss-knit-polo",
      ),
    ]);
    const main = inMain();
    await click("Tisch, Platz 1: Polo-Pullover Lancione");
    for (const name of [
      "Gefaltet einzeln",
      "Gefaltet gestapelt",
      "Liegend ausgebreitet",
    ]) {
      expect(main.getByRole("button", { name })).toBeTruthy();
    }
    expect(main.queryByRole("button", { name: "Hängend frontal" })).toBeNull();
    await click("Schaufensterpuppe, Oberteil: Polo-Pullover Lancione");
    expect(
      main
        .getByRole("button", { name: "Angezogen" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(main.queryByRole("button", { name: "Gefaltet einzeln" })).toBeNull();
  });

  it("keeps a stack's quantity between 2 and 6", async () => {
    const { store } = await mount([stackedTable()]);
    await click("Tisch, Platz 1: Polo-Pullover Lancione");
    const main = inMain();
    // The sketch has the same two buttons on the selected stack; this test is about the bar's.
    const inBar = (name: string): HTMLButtonElement => {
      const found = main
        .getAllByRole<HTMLButtonElement>("button", { name })
        .find((button) => button.closest("[data-cell]") === null);
      if (found === undefined) {
        throw new Error(`no ${name} in the bar`);
      }
      return found;
    };
    const press = async (name: string): Promise<void> => {
      await userEvent.setup().click(inBar(name));
    };
    const isDisabled = (name: string): boolean => inBar(name).disabled;
    const quantity = (): number | undefined =>
      store.getState().project.fixtures[0]?.slots[0]?.quantity;
    expect(main.getByText("3 Teile")).toBeTruthy();
    await press("Ein Teil mehr");
    await press("Ein Teil mehr");
    await press("Ein Teil mehr");
    expect(quantity()).toBe(6);
    expect(main.getByText("6 Teile")).toBeTruthy();
    expect(isDisabled("Ein Teil mehr")).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      await press("Ein Teil weniger");
    }
    expect(quantity()).toBe(2);
    expect(main.getByText("2 Teile")).toBeTruthy();
    expect(isDisabled("Ein Teil weniger")).toBe(true);
    expect(isDisabled("Ein Teil mehr")).toBe(false);
  });

  it("steps a hanging section from 2 to 6 in the bar, never below 2", async () => {
    const { store } = await mount([detectedRail()]);
    await click("Kleiderstange, Abschnitt 1: Veloursjacke Malbano");
    const main = inMain();
    const inBar = (name: string): HTMLButtonElement => {
      const found = main
        .getAllByRole<HTMLButtonElement>("button", { name })
        .find((button) => button.closest("[data-cell]") === null);
      if (found === undefined) {
        throw new Error(`no ${name} in the bar`);
      }
      return found;
    };
    const quantity = (): number | undefined =>
      store.getState().project.fixtures[0]?.slots[0]?.quantity;
    expect(quantity()).toBe(3);
    await userEvent.setup().click(inBar("Ein Teil weniger"));
    expect(quantity()).toBe(2);
    expect(main.getByText("2 Teile")).toBeTruthy();
    expect(inBar("Ein Teil weniger").disabled).toBe(true);
    expect(inBar("Ein Teil mehr").disabled).toBe(false);
    for (let i = 0; i < 4; i += 1) {
      await userEvent.setup().click(inBar("Ein Teil mehr"));
    }
    expect(quantity()).toBe(6);
    expect(main.getByText("6 Teile")).toBeTruthy();
    expect(inBar("Ein Teil mehr").disabled).toBe(true);
    expect(inBar("Ein Teil weniger").disabled).toBe(false);
  });

  it("shows no count pill and no − and + for a standing accessory", async () => {
    const shoes = setDisplay(
      placeProduct(addedTable(), 0, "boss-trainers"),
      0,
      "standing",
    );
    await mount([shoes]);
    expect(shoes.slots[0]?.display).toBe("standing");
    await click("Tisch, Platz 1: Sneaker Baltimore");
    expect(document.querySelectorAll("[data-stack-count]")).toHaveLength(0);
    expect(queryButton("Ein Teil weniger")).toBeNull();
    expect(queryButton("Ein Teil mehr")).toBeNull();
    expect(inMain().queryByText(/Teil/)).toBeNull();
  });

  it("shows no quantity for a display that is not a stack", async () => {
    await mount([placeProduct(addedTable(), 0, "boss-knit-polo")]);
    await click("Tisch, Platz 1: Polo-Pullover Lancione");
    expect(
      inMain().queryByRole("button", { name: "Ein Teil mehr" }),
    ).toBeNull();
    await click("Gefaltet gestapelt");
    expect(inMain().getByText("3 Teile")).toBeTruthy();
  });

  it("clears the slot with Platz leeren and leaves the empty slot selected", async () => {
    const { store } = await mount([detectedRail()]);
    await click("Kleiderstange, Abschnitt 1: Veloursjacke Malbano");
    await click("Platz leeren");
    expect(store.getState().project.fixtures[0]?.slots[0]).toBeNull();
    expect(
      inMain().getByText("Leer. Rechts ein Produkt aus der Kollektion wählen."),
    ).toBeTruthy();
  });
});
