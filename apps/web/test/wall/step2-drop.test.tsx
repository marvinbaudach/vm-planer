import { cleanup, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-drop";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const EMPTY_SLOT = "Kleiderstange, Abschnitt 4: leer";

const product = (name: RegExp): HTMLElement =>
  within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name });

describe("step 2: dropping a product on a slot", () => {
  it("places the dragged product, selects the slot and shows the selected look while over it", async () => {
    const step2 = await mountStep2();
    const dataTransfer = createDataTransfer();
    const slot = inMain().getByRole("button", { name: EMPTY_SLOT });

    fireEvent.dragStart(product(/Hemd Hank/), { dataTransfer });
    expect(dataTransfer.types).toEqual(["application/x-wall-product"]);

    expect(slot.className).not.toContain("bg-paper-shade");
    fireEvent.dragOver(slot, { dataTransfer });
    expect(slot.className).toContain("bg-paper-shade");
    fireEvent.dragLeave(slot, { dataTransfer });
    expect(slot.className).not.toContain("bg-paper-shade");
    fireEvent.dragOver(slot, { dataTransfer });
    fireEvent.drop(slot, { dataTransfer });

    const rail = step2.store
      .getState()
      .project.fixtures.find(({ id }) => id === "det-rail");
    expect(rail?.slots[3]?.productId).toBe("boss-shirt");
    // The rail has no empty slot left: the selection moves on to the shelf's first.
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det-shelf",
      slotIndex: 0,
    });
  });

  it("leaves the dropped piece visible: a selected slot with a piece has no opaque fill", async () => {
    await mountStep2();
    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(product(/Hemd Hank/), { dataTransfer });
    fireEvent.drop(inMain().getByRole("button", { name: EMPTY_SLOT }), {
      dataTransfer,
    });

    const slot = inMain().getByRole("button", {
      name: "Kleiderstange, Abschnitt 4: Hemd Hank",
    });
    fireEvent.click(slot);
    expect(slot.getAttribute("aria-pressed")).toBe("true");
    expect(Array.from(slot.classList)).not.toContain("bg-paper-shade");
  });

  it("selects the slot that already holds the dropped product and changes no project", async () => {
    const step2 = await mountStep2();
    await userEvent
      .setup()
      .click(inMain().getByRole("button", { name: EMPTY_SLOT }));
    expect(step2.store.getState().selection).toMatchObject({ slotIndex: 3 });
    const before = step2.store.getState().project;
    const dataTransfer = createDataTransfer();
    const target = inMain().getByRole("button", {
      name: "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
    });
    const previous = inMain().getByRole("button", { name: EMPTY_SLOT });
    expect(previous.getAttribute("aria-pressed")).toBe("true");

    fireEvent.dragStart(product(/Veloursjacke Malbano/), { dataTransfer });
    fireEvent.drop(target, { dataTransfer });

    expect(step2.store.getState().project).toBe(before);
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 0,
    });
    expect(target.getAttribute("aria-pressed")).toBe("true");
    expect(previous.getAttribute("aria-pressed")).not.toBe("true");
  });

  it("does nothing for a drop that does not carry a product", async () => {
    const step2 = await mountStep2();
    const before = step2.store.getState();
    const dataTransfer = createDataTransfer();
    dataTransfer.setData("text/plain", "boss-shirt");
    const slot = inMain().getByRole("button", { name: EMPTY_SLOT });

    fireEvent.dragOver(slot, { dataTransfer });
    expect(slot.className).not.toContain("bg-paper-shade");
    fireEvent.drop(slot, { dataTransfer });

    expect(step2.store.getState().project).toBe(before.project);
    expect(step2.store.getState().selection).toBe(before.selection);
  });

  it("ignores a dropped id that is not in the collection", async () => {
    const step2 = await mountStep2();
    const before = step2.store.getState().project;
    const dataTransfer = createDataTransfer();
    dataTransfer.setData("application/x-wall-product", "scarf");

    fireEvent.drop(inMain().getByRole("button", { name: EMPTY_SLOT }), {
      dataTransfer,
    });

    expect(step2.store.getState().project).toBe(before);
  });

  it("makes the collection's buttons draggable and keeps their photos out of the drag", async () => {
    await mountStep2();
    const button = product(/Veloursjacke Malbano/);
    expect(button.getAttribute("draggable")).toBe("true");
    expect(button.querySelector("img")?.getAttribute("draggable")).toBe(
      "false",
    );
  });
});
