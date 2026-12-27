import {
  EXAMPLE_PROJECT,
  createFixture,
  placeProduct,
  type Fixture,
} from "@vm-planner/wall";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DRAFT_LINE, TAKEN_HELP } from "../../src/wall/step2/DraftPanel.tsx";
import {
  addByDraft,
  exampleOverrides,
  inMain,
  inSidebar,
  mountStep2,
  type Step2,
} from "./step2-mount.tsx";
import { COLLECTION } from "./test-collection.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-sidebar";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const HINT_WITHOUT =
  "Ein Teil antippen: es kommt auf den nächsten freien Platz. Oder auf einen Platz in der Skizze ziehen.";
const HINT_WITH = "Antippen legt das Teil auf den gewählten Platz.";

const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup();

const fixtureAt = (step2: Step2, index: number): Fixture => {
  const found = step2.store.getState().project.fixtures[index];
  if (found === undefined) {
    throw new Error(`no fixture ${String(index)}`);
  }
  return found;
};

/** A product's button in the collection; the overview has buttons with the same names. */
const product = (name: RegExp): HTMLElement =>
  within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name });

const pressed = (element: HTMLElement): string | null =>
  element.getAttribute("aria-pressed");

const headingsOf = (): readonly (string | null)[] =>
  inSidebar()
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent);

describe("sidebar: the order of the blocks", () => {
  it("puts the collection right after the guideline, before «Möbel hinzufügen»", async () => {
    await mountStep2();
    const headings = headingsOf();
    const at = (title: RegExp): number =>
      headings.findIndex((text) => title.test(text ?? ""));
    expect(at(/^Marke/)).toBeLessThan(at(/^Markenvorgabe/));
    expect(at(/^Markenvorgabe/)).toBeLessThan(at(/^Kollektion/));
    expect(at(/^Kollektion/)).toBeLessThan(at(/^Möbel hinzufügen/));
    expect(at(/^Möbel hinzufügen/)).toBeLessThan(at(/^Übersicht/));
  });
});

describe("sidebar: Möbel hinzufügen", () => {
  const CASES = [
    [
      "Kleiderstange",
      "rail",
      "Kleiderstange, Abschnitt 1: leer",
      "Kleiderstange",
    ],
    [
      "Schaufensterpuppe",
      "mannequin",
      "Schaufensterpuppe, Oberteil: leer",
      "Schaufensterpuppe · unbekleidet",
    ],
    ["Tisch", "table", "Tisch, Platz 1: leer", "Tisch"],
    ["Regal", "shelf", "Regal, Boden 1, Platz 1: leer", "Regal"],
  ] as const;

  it.each(CASES)(
    "adds a %s with «Hier absetzen» and selects it with its first slot",
    async (label, type, firstSlot, tag) => {
      const step2 = await mountStep2({ fixtures: [] });
      await addByDraft(user(), label);
      const added = fixtureAt(step2, 0);
      expect(added.type).toBe(type);
      expect(added.origin).toBe("added");
      expect(pressed(inMain().getByRole("button", { name: tag }))).toBe("true");
      expect(pressed(inMain().getByRole("button", { name: firstSlot }))).toBe(
        "true",
      );
      expect(step2.store.getState().selection).toEqual({
        fixtureId: added.id,
        slotIndex: 0,
      });
      expect(step2.store.getState().draft).toBeNull();
      expect(
        inSidebar().queryByRole("group", { name: "Neues Möbel" }),
      ).toBeNull();
    },
  );

  it("opens a draft on a click on a type and adds nothing", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await user().click(inSidebar().getByRole("button", { name: "Tisch" }));
    expect(step2.store.getState().draft).toMatchObject({ type: "table" });
    expect(step2.store.getState().project.fixtures).toHaveLength(0);
    const types = inSidebar().getByRole("group", { name: "Möbel hinzufügen" });
    expect(
      Array.from(types.querySelectorAll("button")).map((b) => [
        b.textContent,
        pressed(b),
      ]),
    ).toEqual([
      ["Kleiderstange", "false"],
      ["Schaufensterpuppe", "false"],
      ["Tisch", "true"],
      ["Regal", "false"],
    ]);
    expect(
      inSidebar().getByRole("group", { name: "Neues Möbel" }),
    ).toBeTruthy();
    expect(inSidebar().getByText(DRAFT_LINE)).toBeTruthy();
  });

  it("changes nothing on a second click on the pressed type, and switches on another", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await user().click(inSidebar().getByRole("button", { name: "Tisch" }));
    await user().click(
      inSidebar().getByRole("button", { name: "Davor im Raum" }),
    );
    await user().click(inSidebar().getByRole("button", { name: "4" }));
    await user().click(inSidebar().getByRole("button", { name: "Tisch" }));
    expect(step2.store.getState().draft).toMatchObject({
      type: "table",
      columns: 4,
      depth: "front",
    });
    await user().click(inSidebar().getByRole("button", { name: "Regal" }));
    expect(step2.store.getState().draft).toMatchObject({
      type: "shelf",
      depth: "front",
    });
  });

  it("offers the type's column counts, and none for a mannequin", async () => {
    await mountStep2({ fixtures: [] });
    await user().click(
      inSidebar().getByRole("button", { name: "Kleiderstange" }),
    );
    const counts = inSidebar().getByRole("group", {
      name: "Plätze nebeneinander",
    });
    expect(
      Array.from(counts.querySelectorAll("button")).map((b) => b.textContent),
    ).toEqual(["2", "4", "6"]);
    await user().click(
      inSidebar().getByRole("button", { name: "Schaufensterpuppe" }),
    );
    expect(
      inSidebar().queryByRole("group", { name: "Plätze nebeneinander" }),
    ).toBeNull();
  });

  it("sets the columns, the height and the depth of the fixture it places", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await user().click(
      inSidebar().getByRole("button", { name: "Kleiderstange" }),
    );
    await user().click(inSidebar().getByRole("button", { name: "6" }));
    await user().click(
      inSidebar().getByRole("button", { name: "Davor im Raum" }),
    );
    fireEvent.change(inSidebar().getByLabelText("Höhe"), {
      target: { value: "0.3" },
    });
    await user().click(
      inSidebar().getByRole("button", { name: "Hier absetzen" }),
    );
    expect(fixtureAt(step2, 0)).toMatchObject({
      columns: 6,
      depth: "front",
      height: 0.3,
    });
  });

  it("closes the draft with «Abbrechen» and adds nothing", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await user().click(inSidebar().getByRole("button", { name: "Regal" }));
    await user().click(inSidebar().getByRole("button", { name: "Abbrechen" }));
    expect(step2.store.getState().draft).toBeNull();
    expect(step2.store.getState().project.fixtures).toHaveLength(0);
    expect(
      inSidebar().queryByRole("group", { name: "Neues Möbel" }),
    ).toBeNull();
    // The button went with the draft: the focus stays in the main area, not on the page.
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("disables «Hier absetzen» on a taken start place and says what helps", async () => {
    const step2 = await mountStep2({
      fixtures: ["l", "r"].map((id, index) =>
        createFixture({
          id,
          type: "table",
          origin: "added",
          x: index * 0.5,
          width: 0.5,
        }),
      ),
    });
    await user().click(
      inSidebar().getByRole("button", { name: "Kleiderstange" }),
    );
    const place = inSidebar().getByRole<HTMLButtonElement>("button", {
      name: "Hier absetzen",
    });
    expect(place.disabled).toBe(true);
    expect(inSidebar().getByText(TAKEN_HELP)).toBeTruthy();
    // Another depth is a free place: a rail in front of the tables.
    await user().click(
      inSidebar().getByRole("button", { name: "Davor im Raum" }),
    );
    expect(place.disabled).toBe(false);
    expect(step2.store.getState().project.fixtures).toHaveLength(2);
  });

  it("offers exactly the four types and no cabinet", async () => {
    await mountStep2({ fixtures: [] });
    const group = inSidebar().getByRole("group", { name: "Möbel hinzufügen" });
    expect(
      Array.from(group.querySelectorAll("button")).map((b) => b.textContent),
    ).toEqual(["Kleiderstange", "Schaufensterpuppe", "Tisch", "Regal"]);
  });
});

describe("sidebar: Kollektion", () => {
  it("lists the eight products by name, colour and fabric under the brand's name", async () => {
    await mountStep2({ fixtures: [] });
    const list = inSidebar().getByRole("list", {
      name: "Kollektion · BOSS",
    });
    for (const product of COLLECTION) {
      expect(list.textContent).toContain(product.name);
      const card = inSidebar().getByRole("button", {
        name: new RegExp(`^${product.name}`),
      });
      const lines = Array.from(card.querySelectorAll("span"))
        .map((line) => line.textContent)
        .filter((text) => text !== "");
      expect(lines).toEqual(
        product.fabric === undefined
          ? [product.name, product.colorName]
          : [product.name, product.colorName, product.fabric],
      );
      expect(card.textContent).not.toContain("·");
    }
    expect(list.querySelectorAll("li")).toHaveLength(8);
    expect(
      inSidebar().getByRole("button", {
        name: "Veloursjacke Malbano Dunkelbraun Ziegenveloursleder",
      }),
    ).toBeTruthy();
  });

  it("places a product on the selected slot with the type's first display", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await addByDraft(user(), "Kleiderstange");
    expect(inSidebar().getByText(HINT_WITH)).toBeTruthy();
    await user().click(product(/^Anzugsakko Huge/));
    expect(fixtureAt(step2, 0).slots[0]).toEqual({
      productId: "boss-suit-jacket",
      display: "hanging_front",
      quantity: 3,
    });
    expect(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 1: Anzugsakko Huge",
      }),
    ).toBeTruthy();
  });

  it("swaps the product on an occupied slot and keeps its display", async () => {
    const step2 = await mountStep2(exampleOverrides());
    await user().click(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 3: Anzughose Huge",
      }),
    );
    await user().click(product(/^Veloursjacke Malbano/));
    expect(fixtureAt(step2, 1).slots[2]).toEqual({
      productId: "boss-suede-jacket",
      display: "hanging_side",
      quantity: 3,
    });
  });

  it("puts the product on the first free slot when no slot is selected", async () => {
    const step2 = await mountStep2(exampleOverrides());
    expect(inSidebar().getByText(HINT_WITHOUT)).toBeTruthy();
    await user().click(product(/^Veloursjacke Malbano/));
    const rail = step2.store
      .getState()
      .project.fixtures.find(({ id }) => id === "det-rail");
    expect(rail?.slots[3]?.productId).toBe("boss-suede-jacket");
  });

  it("does the same with a fixture alone selected", async () => {
    const step2 = await mountStep2(exampleOverrides());
    await user().click(inMain().getByRole("button", { name: "Kleiderstange" }));
    expect(step2.store.getState().selection?.slotIndex).toBeNull();
    await user().click(product(/^Veloursjacke Malbano/));
    const rail = step2.store
      .getState()
      .project.fixtures.find(({ id }) => id === "det-rail");
    expect(rail?.slots[3]?.productId).toBe("boss-suede-jacket");
  });
});

describe("sidebar: Übersicht", () => {
  it("says nothing is placed", async () => {
    await mountStep2({ fixtures: [] });
    expect(inSidebar().getByText("Noch nichts platziert.")).toBeTruthy();
  });

  it("lists the example layout's eight placements, two lines each", async () => {
    await mountStep2(exampleOverrides());
    const list = inSidebar().getByRole("list", { name: "Übersicht" });
    const rows = Array.from(list.querySelectorAll("li")).map((item) =>
      Array.from(item.querySelectorAll("span")).map((span) => span.textContent),
    );
    expect(rows).toEqual([
      [
        "Veloursjacke Malbano · Hängend frontal (3)",
        "Kleiderstange, Abschnitt 1",
      ],
      ["Anzugsakko Huge · Hängend frontal (3)", "Kleiderstange, Abschnitt 2"],
      ["Anzughose Huge · Hängend seitlich (3)", "Kleiderstange, Abschnitt 3"],
      [
        "Polo-Pullover Lancione · Gefaltet gestapelt (3)",
        "Regal, Boden 2, Platz 1",
      ],
      ["Hemd Hank · Gefaltet einzeln", "Regal, Boden 2, Platz 2"],
      ["Polo Pallas · Angezogen", "Schaufensterpuppe, Oberteil"],
      ["Hose Kaiton · Angezogen", "Schaufensterpuppe, Unterteil"],
      ["Sneaker Baltimore · Einzeln", "Tisch, Platz 1"],
    ]);
    expect(EXAMPLE_PROJECT.fixtures).toHaveLength(5);
  });

  it("selects the slot of a row on click", async () => {
    const step2 = await mountStep2(exampleOverrides());
    await user().click(
      inSidebar().getByRole("button", {
        name: /Hemd Hank · Gefaltet einzeln/,
      }),
    );
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det-shelf",
      slotIndex: 3,
    });
    expect(
      pressed(
        inMain().getByRole("button", {
          name: "Regal, Boden 2, Platz 2: Hemd Hank",
        }),
      ),
    ).toBe("true");
  });

  it("follows a placement as it is made and cleared", async () => {
    await mountStep2({ fixtures: [] });
    await addByDraft(user(), "Tisch");
    await user().click(product(/^Hose Kaiton/));
    expect(
      inSidebar().getByText("Hose Kaiton · Gefaltet einzeln"),
    ).toBeTruthy();
    expect(inSidebar().getByText("Tisch, Platz 1")).toBeTruthy();
    // The selection has moved on to the next empty slot; back to the piece.
    await user().click(
      inMain().getByRole("button", {
        name: "Tisch, Platz 1: Hose Kaiton",
      }),
    );
    await user().click(inMain().getByRole("button", { name: "Platz leeren" }));
    expect(inSidebar().getByText("Noch nichts platziert.")).toBeTruthy();
  });
});

describe("sidebar: Aufbau zurücksetzen", () => {
  const RESET = "Aufbau zurücksetzen";
  const entry = {
    id: "det-rail",
    type: "rail",
    x: 0.2,
    width: 0.3,
    keep: true,
  } as const;
  const detectedRail = (): Fixture =>
    createFixture({
      id: "det-rail",
      type: "rail",
      origin: "detected",
      x: 0.2,
      width: 0.3,
    });
  const addedShelf = (): Fixture =>
    createFixture({
      id: "shelf-1",
      type: "shelf",
      origin: "added",
      x: 0.5,
      width: 0.2,
    });
  const mountWith = (fixtures: readonly Fixture[]): Promise<Step2> =>
    mountStep2({ detected: [entry], fixtures: [...fixtures] });
  const resetButton = (): HTMLButtonElement =>
    inSidebar().getByRole<HTMLButtonElement>("button", { name: RESET });

  it("is disabled while the arrangement is what step 2 starts with", async () => {
    await mountWith([detectedRail()]);
    expect(resetButton().disabled).toBe(true);
  });

  it("is enabled by a change and sets the arrangement back, which undo takes back", async () => {
    const { store } = await mountWith([
      placeProduct(detectedRail(), 0, "boss-suede-jacket"),
      addedShelf(),
    ]);
    expect(resetButton().disabled).toBe(false);
    await user().click(resetButton());
    expect(store.getState().project.fixtures.map(({ id }) => id)).toEqual([
      "det-rail",
    ]);
    expect(store.getState().project.fixtures[0]?.slots[0]).toBeNull();
    expect(resetButton().disabled).toBe(true);
    await user().click(inMain().getByRole("button", { name: "Rückgängig" }));
    expect(store.getState().project.fixtures).toHaveLength(2);
  });

  it("is out of reach while the AI stocks the wall", async () => {
    const { store } = await mountWith([detectedRail(), addedShelf()]);
    expect(resetButton().closest("[inert]")).toBeNull();
    act(() => {
      store.setState({ arrangeActivity: { status: "running" } });
    });
    expect(resetButton().closest("[inert]")).not.toBeNull();
  });
});
