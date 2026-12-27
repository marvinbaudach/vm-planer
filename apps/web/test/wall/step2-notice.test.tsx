import { createFixture } from "@vm-planner/wall";
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, inSidebar, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-notice";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const RAIL_TAG = "Kleiderstange";

/** The line under the bar's rows; it is there from the start, empty. */
const status = (): HTMLElement => inMain().getByRole("status");

const click = async (name: string): Promise<void> => {
  await userEvent.setup().click(inMain().getByRole("button", { name }));
};

const dropOn = (productName: RegExp, slot: string): void => {
  const dataTransfer = createDataTransfer();
  const card = within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name: productName });
  fireEvent.dragStart(card, { dataTransfer });
  fireEvent.drop(inMain().getByRole("button", { name: slot }), {
    dataTransfer,
  });
};

describe("step 2: the notice line", () => {
  it("is empty until an action costs a placement", async () => {
    await mountStep2();
    expect(status().textContent).toBe("");
    await click(RAIL_TAG);
    await click("Schmaler");
    expect(status().textContent).not.toBe("");
  });

  it("names the placement that a narrower fixture no longer has a slot for", async () => {
    const step2 = await mountStep2();
    await click(RAIL_TAG);
    await click("Schmaler");
    // The example rail holds a coat, a dress and a blazer; two columns keep the first two.
    expect(status().textContent).toBe(
      "Anzughose Huge wurde entfernt, weil der Platz weggefallen ist.",
    );
    expect(
      step2.store
        .getState()
        .project.fixtures.find(({ id }) => id === "det-rail")?.slots,
    ).toHaveLength(2);
  });

  it("names several lost placements together", async () => {
    const step2 = await mountStep2();
    act(() => {
      step2.store.getState().placeProduct("det-rail", 3, "boss-knit-polo");
    });
    await click(RAIL_TAG);
    await click("Schmaler");
    expect(status().textContent).toBe(
      "Anzughose Huge und Polo-Pullover Lancione wurden entfernt, weil die Plätze weggefallen sind.",
    );
  });

  it("says nothing when the narrower fixture loses no placement", async () => {
    const step2 = await mountStep2();
    act(() => {
      step2.store.getState().clearSlot("det-rail", 2);
    });
    await click(RAIL_TAG);
    await click("Schmaler");
    expect(status().textContent).toBe("");
  });

  it("says which product a drop replaced", async () => {
    await mountStep2();
    dropOn(/Hemd Hank/, "Kleiderstange, Abschnitt 2: Anzugsakko Huge");
    expect(status().textContent).toBe("Hemd Hank ersetzt Anzugsakko Huge.");
  });

  it("says nothing for a drop on an empty slot or for the same product", async () => {
    await mountStep2();
    dropOn(/Hemd Hank/, "Kleiderstange, Abschnitt 4: leer");
    expect(status().textContent).toBe("");
    dropOn(
      /Veloursjacke Malbano/,
      "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
    );
    expect(status().textContent).toBe("");
  });

  it("goes when something else is selected or changed", async () => {
    await mountStep2();
    dropOn(/Hemd Hank/, "Kleiderstange, Abschnitt 2: Anzugsakko Huge");
    expect(status().textContent).not.toBe("");
    await click("Regal");
    expect(status().textContent).toBe("");

    dropOn(/Hose Kaiton/, "Kleiderstange, Abschnitt 1: Veloursjacke Malbano");
    expect(status().textContent).toBe(
      "Hose Kaiton ersetzt Veloursjacke Malbano.",
    );
    await click("Davor im Raum");
    expect(status().textContent).toBe("");
  });

  it("refuses a new fixture that finds no free place, in the draft panel", async () => {
    const step2 = await mountStep2({
      fixtures: [
        createFixture({
          id: "l",
          type: "table",
          origin: "added",
          x: 0,
          width: 0.5,
        }),
        createFixture({
          id: "r",
          type: "table",
          origin: "added",
          x: 0.5,
          width: 0.5,
        }),
      ],
    });
    await userEvent
      .setup()
      .click(inSidebar().getByRole("button", { name: "Kleiderstange" }));
    // No notice any more: the draft's panel refuses the taken place and says what helps.
    expect(status().textContent).toBe("");
    expect(
      inSidebar().getByRole<HTMLButtonElement>("button", {
        name: "Hier absetzen",
      }).disabled,
    ).toBe(true);
    expect(step2.store.getState().project.fixtures).toHaveLength(2);
  });

  it("says nothing for a fixture that finds a place", async () => {
    await mountStep2();
    await userEvent
      .setup()
      .click(inSidebar().getByRole("button", { name: "Schaufensterpuppe" }));
    await userEvent
      .setup()
      .click(inSidebar().getByRole("button", { name: "Hier absetzen" }));
    expect(status().textContent).toBe("");
  });
});

describe("step 2: deleting a fixture", () => {
  const select = (step2: Step2, fixtureId: string): void => {
    act(() => {
      step2.store.getState().select({ fixtureId, slotIndex: null });
    });
  };

  it("names the pieces that went with the fixture", async () => {
    const step2 = await mountStep2();
    select(step2, "added-mannequin");
    await click("Löschen");
    expect(status().textContent).toBe(
      "Polo Pallas und Hose Kaiton wurden entfernt, weil das Möbel gelöscht wurde.",
    );
    expect(
      step2.store
        .getState()
        .project.fixtures.some(({ id }) => id === "added-mannequin"),
    ).toBe(false);
  });

  it("uses the singular for one piece", async () => {
    const step2 = await mountStep2();
    act(() => {
      step2.store.getState().clearSlot("added-mannequin", 1);
    });
    select(step2, "added-mannequin");
    await click("Löschen");
    expect(status().textContent).toBe(
      "Polo Pallas wurde entfernt, weil das Möbel gelöscht wurde.",
    );
  });

  it("says nothing for a fixture without pieces", async () => {
    const step2 = await mountStep2({
      fixtures: [
        createFixture({
          id: "empty",
          type: "table",
          origin: "added",
          x: 0.2,
          width: 0.3,
        }),
      ],
    });
    select(step2, "empty");
    await click("Löschen");
    expect(status().textContent).toBe("");
    expect(step2.store.getState().project.fixtures).toHaveLength(0);
  });
});
