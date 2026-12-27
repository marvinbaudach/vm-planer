import { createFixture, type Fixture, type Placement } from "@vm-planner/wall";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  URL.createObjectURL = () => "blob:step2-stack-count";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const stack = (quantity: number, productId = "boss-knit-polo"): Placement => ({
  productId,
  display: "folded_stack",
  quantity,
});

/** A table with the given slots (it has more slots than these; the rest are empty). */
const table = (...slots: (Placement | null)[]): Fixture => {
  const base = createFixture({
    id: "t",
    type: "table",
    origin: "added",
    x: 0.3,
    width: 0.4,
  });
  return {
    ...base,
    slots: base.slots.map((_, index) => slots[index] ?? null),
  };
};

const mount = (...slots: (Placement | null)[]): Promise<Step2> =>
  mountStep2({ detected: [], fixtures: [table(...slots)] });

const slot = (name: RegExp): HTMLElement =>
  inMain().getByRole("button", { name });
const SLOT_1 = /Platz 1:/;
const SLOT_2 = /Platz 2:/;
const tableSlots = (step2: Step2): Fixture["slots"] =>
  step2.store.getState().project.fixtures[0]?.slots ?? [];
/** The «−» and «+» of the sketch; the selection bar has buttons of the same names. */
const onStack = (name: string): HTMLButtonElement[] =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      `[data-cell] button[aria-label="${name}"]`,
    ),
  );
const the = (name: string): HTMLButtonElement => {
  const [button] = onStack(name);
  if (button === undefined) {
    throw new Error(`no ${name} on a stack`);
  }
  return button;
};
const counts = (): string[] =>
  Array.from(document.querySelectorAll("[data-stack-count]")).map(
    (element) => element.textContent,
  );

describe("step 2: the count on a stack", () => {
  it("shows the number of pieces on every stack and on nothing else", async () => {
    await mount(
      stack(3),
      stack(5, "boss-shirt"),
      placement("boss-shirt", "folded_single"),
    );
    expect(counts()).toEqual(["×3", "×5"]);
  });

  it("follows the quantity", async () => {
    const step2 = await mount(stack(3));
    step2.store.getState().setQuantity("t", 0, 6);
    await Promise.resolve();
    expect(counts()).toEqual(["×6"]);
  });

  it("takes no pointer while the slot is not selected, so a press goes to the slot", async () => {
    await mount(stack(3));
    const badge = document.querySelector("[data-stack-count]");
    expect(badge?.parentElement?.className).toContain("pointer-events-none");
    expect(onStack("Ein Teil mehr")).toHaveLength(0);
  });
});

const REGION_PX = 500;

/** Presses at x and drags 100 px to the right on the region (a fixture moves by that). */
function dragFrom(target: Element): void {
  const box = screen.getByTestId("region");
  box.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: REGION_PX,
      bottom: REGION_PX,
      width: REGION_PX,
      height: REGION_PX,
    }) as DOMRect;
  const press = { button: 0, buttons: 1, pointerId: 1 };
  fireEvent.pointerDown(target, { ...press, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(box, { ...press, clientX: 150, clientY: 100 });
  fireEvent.pointerMove(box, { ...press, clientX: 200, clientY: 100 });
  fireEvent.pointerUp(box, { ...press, clientX: 200, clientY: 100 });
}

describe("step 2: the minus and plus on the selected stack", () => {
  it("do not grab the fixture, where its body does", async () => {
    const user = userEvent.setup();
    const step2 = await mount(stack(3));
    await user.click(slot(SLOT_1));
    const x = step2.store.getState().project.fixtures[0]?.x;
    dragFrom(the("Ein Teil mehr"));
    dragFrom(document.querySelector("[data-stack-count]") as Element);
    expect(step2.store.getState().project.fixtures[0]?.x).toBe(x);
    // The same gesture on the fixture's own box moves it, so the test can tell.
    dragFrom(document.querySelector("[data-fixture]") as Element);
    expect(step2.store.getState().project.fixtures[0]?.x).not.toBe(x);
  });

  it("appear on the selected stack only", async () => {
    const user = userEvent.setup();
    await mount(stack(3), stack(4, "boss-shirt"));
    expect(onStack("Ein Teil mehr")).toHaveLength(0);
    await user.click(slot(SLOT_1));
    expect(onStack("Ein Teil mehr")).toHaveLength(1);
    expect(onStack("Ein Teil weniger")).toHaveLength(1);
  });

  it("change the quantity through the store, and neither select nor start a drag", async () => {
    const user = userEvent.setup();
    const step2 = await mount(stack(3), stack(4, "boss-shirt"));
    await user.click(slot(SLOT_1));
    const selection = step2.store.getState().selection;
    const more = the("Ein Teil mehr");
    await user.click(more);
    expect(tableSlots(step2)[0]).toEqual(stack(4));
    await user.click(the("Ein Teil weniger"));
    await user.click(the("Ein Teil weniger"));
    expect(tableSlots(step2)[0]).toEqual(stack(2));
    expect(step2.store.getState().selection).toBe(selection);
    expect(counts()).toEqual(["×2", "×4"]);
  });

  it("keep Delete and Backspace to themselves, so the stack stays", async () => {
    const user = userEvent.setup();
    const step2 = await mount(stack(3));
    await user.click(slot(SLOT_1));
    const more = the("Ein Teil mehr");
    more.focus();
    await user.keyboard("{Delete}");
    await user.keyboard("{Backspace}");
    expect(tableSlots(step2)[0]).toEqual(stack(3));
  });

  it("are disabled at the smallest and the largest stack", async () => {
    const user = userEvent.setup();
    await mount(stack(2), stack(6, "boss-shirt"));
    await user.click(slot(SLOT_1));
    expect(the("Ein Teil weniger").disabled).toBe(true);
    await user.click(slot(SLOT_2));
    expect(the("Ein Teil mehr").disabled).toBe(true);
  });
});

/** Lifts the garment of one slot and drops it on another, as a browser does. */
function drag(from: HTMLElement, to: HTMLElement): void {
  const dataTransfer = createDataTransfer();
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragOver(to, { dataTransfer });
  fireEvent.drop(to, { dataTransfer });
  fireEvent.dragEnd(from, { dataTransfer });
}

describe("step 2: dragging a stack onto a stack of the same product", () => {
  it("merges them and says so in the bar", async () => {
    const step2 = await mount(stack(2), stack(3));
    drag(slot(SLOT_1), slot(SLOT_2));
    expect(tableSlots(step2).slice(0, 2)).toEqual([null, stack(5)]);
    expect(inMain().getByRole("status").textContent).toContain(
      "Stapel zusammengelegt: 5 Teile",
    );
  });

  it("warns when the target has no room and moves nothing", async () => {
    const step2 = await mount(stack(3), stack(6));
    const before = step2.store.getState().project;
    drag(slot(SLOT_1), slot(SLOT_2));
    expect(step2.store.getState().project).toBe(before);
    expect(inMain().getByRole("status").textContent).toBe(
      "Hier passt nichts dazu: Ein Stapel hat mindestens 2 und höchstens 6 Teile.",
    );
  });

  it("shows the merged stack as the ghost while it is over the target", async () => {
    await mount(stack(2), stack(3));
    const dataTransfer = createDataTransfer();
    const target = slot(SLOT_2);
    fireEvent.dragStart(slot(SLOT_1), { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    const ghost = target.querySelector('[data-ware="ghost"]');
    expect(ghost?.children).toHaveLength(5);
  });
});

function placement(productId: string, display: "folded_single"): Placement {
  return { productId, display, quantity: 1 };
}
