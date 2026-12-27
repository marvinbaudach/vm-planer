import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-garment";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const COAT_SLOT = "Kleiderstange, Abschnitt 1: Veloursjacke Malbano";
const DRESS_SLOT = "Kleiderstange, Abschnitt 2: Anzugsakko Huge";
const BLAZER_SLOT = "Kleiderstange, Abschnitt 3: Anzughose Huge";
const EMPTY_SLOT = "Kleiderstange, Abschnitt 4: leer";

const slot = (name: string): HTMLElement =>
  inMain().getByRole("button", { name });
const rail = (step2: Step2): Fixture["slots"] =>
  step2.store.getState().project.fixtures.find(({ id }) => id === "det-rail")
    ?.slots ?? [];
const status = (): HTMLElement => inMain().getByRole("status");

type Fixture = { readonly slots: readonly unknown[] };

/** Lifts the garment of one slot and drops it on another, as a browser does. */
function drag(from: string, to: string): void {
  const dataTransfer = createDataTransfer();
  // Both slots are looked up before the drop: their labels change with the move.
  const source = slot(from);
  const target = slot(to);
  fireEvent.dragStart(source, { dataTransfer });
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
  fireEvent.dragEnd(source, { dataTransfer });
}

describe("step 2: the cross on an occupied slot", () => {
  it("is a button of its own with the garment's and the slot's name, only on occupied slots", async () => {
    await mountStep2();
    expect(
      inMain().getByRole("button", {
        name: "Veloursjacke Malbano von Kleiderstange, Abschnitt 1 entfernen",
      }),
    ).toBeTruthy();
    expect(
      inMain().queryByRole("button", { name: /Abschnitt 4 entfernen/ }),
    ).toBeNull();
    // Not inside the slot's button: a button in a button is no valid page.
    const cross = inMain().getByRole("button", {
      name: "Veloursjacke Malbano von Kleiderstange, Abschnitt 1 entfernen",
    });
    expect(cross.closest("[data-slot]")).toBeNull();
  });

  it("empties the slot with the store's own action, and neither selects it nor moves the selection", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    await user.click(slot(DRESS_SLOT));
    const selection = step2.store.getState().selection;
    expect(selection).toEqual({ fixtureId: "det-rail", slotIndex: 1 });

    await user.click(
      inMain().getByRole("button", {
        name: "Veloursjacke Malbano von Kleiderstange, Abschnitt 1 entfernen",
      }),
    );

    expect(rail(step2)[0]).toBeNull();
    expect(step2.store.getState().selection).toBe(selection);
    expect(slot("Kleiderstange, Abschnitt 1: leer")).toBeTruthy();
  });

  it("starts no fixture drag when it is pressed", async () => {
    const step2 = await mountStep2();
    const cross = inMain().getByRole("button", {
      name: "Veloursjacke Malbano von Kleiderstange, Abschnitt 1 entfernen",
    });
    const before = step2.store.getState().project;
    fireEvent.pointerDown(cross, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(cross, { clientX: 160, clientY: 100, buttons: 1 });
    fireEvent.pointerUp(cross, { clientX: 160, clientY: 100 });
    expect(step2.store.getState().project).toBe(before);
  });

  it("stays visible on the selected slot, and is reached by the keyboard", async () => {
    const user = userEvent.setup();
    await mountStep2();
    const cross = inMain().getByRole("button", {
      name: "Anzugsakko Huge von Kleiderstange, Abschnitt 2 entfernen",
    });
    expect(cross.className).toContain("opacity-0");
    await user.click(slot(DRESS_SLOT));
    expect(cross.className).toContain("opacity-100");
    expect(cross.className).not.toContain("opacity-0");
    // Hidden, it takes no pointer; shown on hover, focus or selection.
    const other = inMain().getByRole("button", {
      name: "Veloursjacke Malbano von Kleiderstange, Abschnitt 1 entfernen",
    });
    expect(other.className).toContain("pointer-events-none");
    expect(other.className).toContain("focus-visible:opacity-100");
    expect(cross.tabIndex).toBe(0);
  });

  it("shows on hover only where the slot is 28 px wide, and stays pressable once the slot is selected", async () => {
    const user = userEvent.setup();
    await mountStep2();
    const cross = inMain().getByRole("button", {
      name: "Anzugsakko Huge von Kleiderstange, Abschnitt 2 entfernen",
    });
    // No hover rule outside the width query: a narrow slot's first press must select, not remove.
    expect(cross.className).not.toMatch(/(^|\s)group-hover:/);
    expect(cross.className).toContain(
      "@min-[28px]:group-hover:pointer-events-auto",
    );
    // Nor a rule on the focus a press gives the slot: the cross would turn pressable between press and release, and the click would be lost.
    expect(cross.className).not.toContain("group-focus-within");
    expect(cross.closest("[data-cell]")?.className).toContain("@container");
    await user.click(slot(DRESS_SLOT));
    expect(cross.className).toContain("pointer-events-auto");
    expect(cross.className).not.toContain("pointer-events-none");
  });

  it("covers a corner of the slot, never its middle", async () => {
    await mountStep2();
    const cross = inMain().getByRole("button", {
      name: "Anzugsakko Huge von Kleiderstange, Abschnitt 2 entfernen",
    });
    // A share of the slot's width and height below 100 % each, and under half the height.
    expect(cross.style.width).toBe("max(16px, min(32px, 65%))");
    expect(cross.style.height).toBe("max(16px, min(32px, 40%))");
  });

  it("takes no pointer while a garment is dragged, so a drop on its corner reaches the slot", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.click(slot(DRESS_SLOT));
    const cross = inMain().getByRole("button", {
      name: "Anzugsakko Huge von Kleiderstange, Abschnitt 2 entfernen",
    });
    expect(cross.className).toContain("pointer-events-auto");
    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(slot(COAT_SLOT), { dataTransfer });
    expect(cross.className).toContain("pointer-events-none");
    expect(cross.className).not.toContain("pointer-events-auto");
    fireEvent.dragEnd(slot(COAT_SLOT), { dataTransfer });
    expect(cross.className).toContain("pointer-events-auto");
  });

  it("leaves the focus on the slot, so a keyboard goes on from there", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.click(
      inMain().getByRole("button", {
        name: "Veloursjacke Malbano von Kleiderstange, Abschnitt 1 entfernen",
      }),
    );
    expect(document.activeElement).toBe(
      slot("Kleiderstange, Abschnitt 1: leer"),
    );
  });
});

describe("step 2: Delete and Backspace in the sketch", () => {
  it("empty the slot that holds the focus", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    await user.click(slot(COAT_SLOT));
    await user.keyboard("{Delete}");
    expect(rail(step2)[0]).toBeNull();
    await user.click(slot(DRESS_SLOT));
    await user.keyboard("{Backspace}");
    expect(rail(step2)[1]).toBeNull();
    expect(rail(step2)[2]).not.toBeNull();
  });

  it("empty the slot of the focused cross", async () => {
    const step2 = await mountStep2();
    const cross = inMain().getByRole("button", {
      name: "Anzugsakko Huge von Kleiderstange, Abschnitt 2 entfernen",
    });
    act(() => {
      cross.focus();
    });
    fireEvent.keyDown(cross, { key: "Delete" });
    expect(rail(step2)[1]).toBeNull();
  });

  it("empty the selected slot when the focus is at rest, on the region or on the page", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    await user.click(slot(BLAZER_SLOT));
    fireEvent.keyDown(screen.getByTestId("region"), { key: "Delete" });
    expect(rail(step2)[2]).toBeNull();
    await user.click(slot(DRESS_SLOT));
    fireEvent.keyDown(document.body, { key: "Backspace" });
    expect(rail(step2)[1]).toBeNull();
    expect(rail(step2)[0]).not.toBeNull();
  });

  it("do nothing with the focus on a fixture's tag, even with a slot selected", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    await user.click(slot(BLAZER_SLOT));
    const before = step2.store.getState().project;
    const tag = document.querySelector('[data-fixture-tag="det-shelf"] button');
    if (!(tag instanceof HTMLElement)) throw new Error("no shelf tag");
    act(() => {
      tag.focus();
    });
    fireEvent.keyDown(tag, { key: "Delete" });
    fireEvent.keyDown(tag, { key: "Backspace" });
    expect(step2.store.getState().project).toBe(before);
  });

  it("move the focus to the slot when the cross held it, as a click on the cross does", async () => {
    const step2 = await mountStep2();
    const cross = inMain().getByRole("button", {
      name: "Anzugsakko Huge von Kleiderstange, Abschnitt 2 entfernen",
    });
    act(() => {
      cross.focus();
    });
    fireEvent.keyDown(cross, { key: "Delete" });
    expect(rail(step2)[1]).toBeNull();
    expect(document.activeElement).toBe(
      slot("Kleiderstange, Abschnitt 2: leer"),
    );
  });

  it("do nothing on an empty slot, for other keys, or outside the sketch", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    const before = step2.store.getState().project;
    await user.click(slot(EMPTY_SLOT));
    await user.keyboard("{Delete}");
    await user.click(slot(COAT_SLOT));
    await user.keyboard("{Enter}");
    expect(step2.store.getState().project).toBe(before);
    // The bar is not the sketch.
    const button = inMain().getByRole("button", {
      name: "Nach links schieben",
    });
    act(() => {
      button.focus();
    });
    fireEvent.keyDown(button, { key: "Delete" });
    expect(step2.store.getState().project).toBe(before);
  });
});

describe("step 2: moving a garment from slot to slot", () => {
  it("makes an occupied slot a drag source and an empty one not", async () => {
    await mountStep2();
    expect(slot(COAT_SLOT).getAttribute("draggable")).toBe("true");
    expect(slot(EMPTY_SLOT).getAttribute("draggable")).toBe("false");
  });

  it("moves the garment to an empty slot, selects it there, and leaves the source empty", async () => {
    const step2 = await mountStep2();
    drag(COAT_SLOT, EMPTY_SLOT);
    const slots = rail(step2) as readonly ({ productId: string } | null)[];
    expect(slots[0]).toBeNull();
    expect(slots[3]?.productId).toBe("boss-suede-jacket");
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 3,
    });
    expect(status().textContent).toBe("");
  });

  it("swaps with an occupied slot, so nothing is lost", async () => {
    const step2 = await mountStep2();
    drag(COAT_SLOT, DRESS_SLOT);
    const slots = rail(step2) as readonly ({ productId: string } | null)[];
    expect(slots[0]?.productId).toBe("boss-suit-jacket");
    expect(slots[1]?.productId).toBe("boss-suede-jacket");
    expect(status().textContent).toBe("");
  });

  it("moves to another fixture and says when the display had to change", async () => {
    const step2 = await mountStep2();
    // The blazer hangs from the side; a shelf only takes folded and flat pieces.
    drag(BLAZER_SLOT, "Regal, Boden 1, Platz 1: leer");
    const shelf = step2.store
      .getState()
      .project.fixtures.find(({ id }) => id === "det-shelf");
    expect(shelf?.slots[0]).toEqual({
      productId: "boss-suit-trousers",
      display: "folded_single",
      quantity: 1,
    });
    expect(rail(step2)[2]).toBeNull();
    expect(status().textContent).toBe(
      "Anzughose Huge: Darstellung angepasst auf Gefaltet einzeln.",
    );
  });

  it("says so for both garments when a swap changes both displays", async () => {
    const step2 = await mountStep2();
    // The blazer hangs from the side, the pullover lies stacked on the shelf: each goes where the other was.
    drag(BLAZER_SLOT, "Regal, Boden 2, Platz 1: Polo-Pullover Lancione");
    const fixtures = step2.store.getState().project.fixtures;
    expect(fixtures.find(({ id }) => id === "det-rail")?.slots[2]).toEqual({
      productId: "boss-knit-polo",
      display: "hanging_front",
      quantity: 3,
    });
    expect(fixtures.find(({ id }) => id === "det-shelf")?.slots[2]).toEqual({
      productId: "boss-suit-trousers",
      display: "folded_single",
      quantity: 1,
    });
    expect(status().textContent).toBe(
      "Anzughose Huge: Darstellung angepasst auf Gefaltet einzeln. Polo-Pullover Lancione: Darstellung angepasst auf Hängend frontal.",
    );
  });

  it("changes nothing when it is dropped on its own slot", async () => {
    const step2 = await mountStep2();
    const before = step2.store.getState().project;
    drag(COAT_SLOT, COAT_SLOT);
    expect(step2.store.getState().project).toBe(before);
  });

  it("changes nothing when it is dropped outside any slot, and never deletes", async () => {
    const step2 = await mountStep2();
    const before = step2.store.getState().project;
    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(slot(COAT_SLOT), { dataTransfer });
    fireEvent.dragEnd(slot(COAT_SLOT), { dataTransfer });
    expect(step2.store.getState().project).toBe(before);
    expect(document.querySelector('[data-ware="lifted"]')).toBeNull();
  });

  it("shows the source see-through and the target ringed with the ghost while it is carried", async () => {
    await mountStep2();
    const dataTransfer = createDataTransfer();
    const target = slot(EMPTY_SLOT);
    fireEvent.dragStart(slot(COAT_SLOT), { dataTransfer });
    expect(
      slot(COAT_SLOT).querySelector('[data-ware="lifted"]'),
    ).not.toBeNull();
    fireEvent.dragOver(target, { dataTransfer });
    expect(target.className).toContain("outline-4");
    expect(
      target.querySelector('[data-ware="ghost"] img')?.getAttribute("src"),
    ).toBe("/wall/collection/boss-suede-jacket.webp");
    // Over its own slot nothing is aimed at.
    fireEvent.dragLeave(target, { dataTransfer });
    fireEvent.dragOver(slot(COAT_SLOT), { dataTransfer });
    expect(slot(COAT_SLOT).className).not.toContain("outline-4");
    fireEvent.dragEnd(slot(COAT_SLOT), { dataTransfer });
    expect(document.querySelector('[data-ware="lifted"]')).toBeNull();
  });

  it("ignores a slot drag that carries nonsense", async () => {
    const step2 = await mountStep2();
    const before = step2.store.getState().project;
    const dataTransfer = createDataTransfer();
    dataTransfer.setData("application/x-wall-slot", "{not json");
    fireEvent.dragOver(slot(EMPTY_SLOT), { dataTransfer });
    fireEvent.drop(slot(EMPTY_SLOT), { dataTransfer });
    dataTransfer.setData(
      "application/x-wall-slot",
      JSON.stringify({ fixtureId: 3 }),
    );
    fireEvent.drop(slot(EMPTY_SLOT), { dataTransfer });
    expect(step2.store.getState().project).toBe(before);
  });
});
