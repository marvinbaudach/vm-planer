import { createFixture, type Fixture, type Placement } from "@vm-planner/wall";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-table-place";
  URL.revokeObjectURL = () => undefined;
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
});

afterEach(cleanup);

const stack = (quantity: number): Placement => ({
  productId: "boss-knit-polo",
  display: "folded_stack",
  quantity,
});

const table = (placement: Placement | null = null): Fixture => {
  const base = createFixture({
    id: "table",
    type: "table",
    origin: "added",
    x: 0.3,
    width: 0.4,
  });
  return {
    ...base,
    slots: base.slots.map((_, index) => (index === 0 ? placement : null)),
  };
};

const shelf = (): Fixture =>
  createFixture({
    id: "shelf",
    type: "shelf",
    origin: "added",
    x: 0.2,
    width: 0.4,
  });

const cell = (fixtureId: string, index = 0): HTMLElement => {
  const found = document.querySelector<HTMLElement>(
    `[data-fixture="${fixtureId}"] [data-cell="${String(index)}"]`,
  );
  if (found === null) throw new Error(`no cell ${fixtureId}/${String(index)}`);
  return found;
};

const tableElement = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('[data-fixture="table"]');
  if (found === null) throw new Error("no table");
  return found;
};

describe("table place geometry and pointer", () => {
  it("sizes the cell to an empty place and grows it to the height of a six-piece stack", async () => {
    await mountStep2({ detected: [], fixtures: [table()] });
    const empty = cell("table");
    const emptyTop = Number.parseFloat(empty.style.top);
    const emptyHeight = Number.parseFloat(empty.style.height);
    expect(empty.style.top).toBe("38.07%");
    expect(empty.style.height).toBe("8.93%");

    cleanup();
    await mountStep2({ detected: [], fixtures: [table(stack(6))] });
    const stocked = cell("table");
    expect(stocked.style.top).toBe("7.99%");
    expect(stocked.style.height).toBe("39.01%");
    expect(Number.parseFloat(stocked.style.top)).toBeLessThan(emptyTop);
    expect(Number.parseFloat(stocked.style.height)).toBeGreaterThan(
      emptyHeight,
    );
  });

  it("keeps a shelf cell at its slot size", async () => {
    await mountStep2({ detected: [], fixtures: [shelf()] });
    expect(cell("shelf").style.top).toBe("3%");
    expect(cell("shelf").style.height).toBe("29%");
  });

  it("fills an empty table place with the full-height ghost", async () => {
    const user = userEvent.setup();
    await mountStep2({ detected: [], fixtures: [table()] });
    const target = inMain().getByRole("button", {
      name: "Tisch, Platz 1: leer",
    });
    await user.hover(inSidebar().getByRole("button", { name: /^Hemd Hank/ }));
    const ghost = target.querySelector<HTMLElement>('[data-ware="ghost"]');
    const mark = ghost?.firstElementChild as HTMLElement | null;
    expect(mark?.style.top).toBe("0%");
    expect(mark?.style.height).toBe("100%");
  });

  it("lets the pointer through above the table and explicitly enables its controls", async () => {
    const user = userEvent.setup();
    const step = await mountStep2({
      detected: [],
      fixtures: [
        table(stack(3)),
        createFixture({
          id: "rail",
          type: "rail",
          origin: "added",
          x: 0.1,
          width: 0.3,
        }),
      ],
    });
    const tableNode = tableElement();
    expect(tableNode.className).toContain("pointer-events-none");
    const pad = tableNode.querySelector<HTMLElement>("[data-body]");
    expect(pad?.getAttribute("aria-hidden")).toBe("true");
    expect(pad?.style.top).toBe("47%");
    expect(pad?.className).toContain("pointer-events-auto");
    expect(tableNode.querySelector("[data-slot]")?.className).toContain(
      "pointer-events-auto",
    );

    act(() => {
      step.store.getState().select({ fixtureId: "table", slotIndex: null });
    });
    const handles =
      tableElement().querySelectorAll<HTMLElement>("[data-handle]");
    expect(handles.length).toBeGreaterThan(0);
    for (const handle of handles)
      expect(handle.className).toContain("pointer-events-auto");
    const slot = tableNode.querySelector<HTMLButtonElement>("[data-slot='0']");
    if (slot === null) throw new Error("no occupied table slot");
    await user.click(slot);
    const controls = tableNode.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Ein Teil weniger"], [aria-label="Ein Teil mehr"]',
    );
    expect(controls).toHaveLength(2);
    for (const control of controls)
      expect(control.className).toContain("pointer-events-auto");
    const count =
      tableElement().querySelector<HTMLElement>("[data-stack-count]");
    expect(count?.parentElement?.className).toContain("pointer-events-auto");
    expect(tableElement().querySelector("[data-remove]")?.className).toContain(
      "pointer-events-auto",
    );

    const rail = document.querySelector<HTMLElement>('[data-fixture="rail"]');
    expect(rail?.className).not.toContain("pointer-events-none");
    expect(rail?.querySelector("[data-body]")).toBeNull();
  });

  it("moves the table when a drag starts on its body pad", async () => {
    const step = await mountStep2({ detected: [], fixtures: [table()] });
    const region = screen.getByTestId("region");
    region.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 500,
      bottom: 500,
      width: 500,
      height: 500,
      toJSON: () => ({}),
    });
    const before = step.store.getState().project.fixtures[0]?.x;
    const pad = tableElement().querySelector("[data-body]");
    if (pad === null) throw new Error("no body pad");
    fireEvent.pointerDown(pad, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(region, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 150,
      clientY: 100,
    });
    fireEvent.pointerUp(region, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 150,
      clientY: 100,
    });
    expect(step.store.getState().project.fixtures[0]?.x).not.toBe(before);
  });
});
