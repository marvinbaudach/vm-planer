import { createFixture, placeProduct, type Fixture } from "@vm-planner/wall";
import { act, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-keys";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.3,
    width: 0.3,
  });

const table = (): Fixture =>
  createFixture({
    id: "table-1",
    type: "table",
    origin: "added",
    x: 0.6,
    width: 0.3,
  });

const mount = (fixtures: readonly Fixture[]): Promise<Step2> =>
  mountStep2({ fixtures: [...fixtures] });

const fixtureOf = ({ store }: Step2, id: string): Fixture => {
  const found = store.getState().project.fixtures.find((f) => f.id === id);
  if (found === undefined) {
    throw new Error(`no fixture ${id}`);
  }
  return found;
};

const press = (key: string, init: KeyboardEventInit = {}): boolean =>
  fireEvent.keyDown(document.body, { key, ...init });

describe("step 2 keys: undo and redo", () => {
  it("takes a placement back with Ctrl+Z and puts it again with Ctrl+Shift+Z and Ctrl+Y", async () => {
    const step = await mount([rail()]);
    act(() => {
      step.store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    });
    press("z", { ctrlKey: true });
    expect(fixtureOf(step, "det-rail").slots[0]).toBeNull();
    press("Z", { ctrlKey: true, shiftKey: true });
    expect(fixtureOf(step, "det-rail").slots[0]?.productId).toBe(
      "boss-suede-jacket",
    );
    press("z", { metaKey: true });
    expect(fixtureOf(step, "det-rail").slots[0]).toBeNull();
    press("y", { ctrlKey: true });
    expect(fixtureOf(step, "det-rail").slots[0]?.productId).toBe(
      "boss-suede-jacket",
    );
  });

  it("has the two buttons, disabled while there is nothing to take", async () => {
    const step = await mount([rail()]);
    const undo = inMain().getByRole<HTMLButtonElement>("button", {
      name: "Rückgängig",
    });
    const redo = inMain().getByRole<HTMLButtonElement>("button", {
      name: "Wiederholen",
    });
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(true);
    expect(undo.getAttribute("aria-keyshortcuts")).toContain("Control+Z");
    act(() => {
      step.store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    });
    await userEvent.setup().click(undo);
    expect(fixtureOf(step, "det-rail").slots[0]).toBeNull();
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(false);
  });

  it("leaves Ctrl+Z to a text field", async () => {
    const step = await mount([rail()]);
    act(() => {
      step.store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    });
    const field = document.createElement("textarea");
    document.body.append(field);
    fireEvent.keyDown(field, { key: "z", ctrlKey: true });
    field.remove();
    expect(fixtureOf(step, "det-rail").slots[0]?.productId).toBe(
      "boss-suede-jacket",
    );
  });

  it("ignores a key that another handler used, Alt, and a composition", async () => {
    const step = await mount([rail()]);
    act(() => {
      step.store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    });
    press("z", { ctrlKey: true, altKey: true });
    press("z", { ctrlKey: true, isComposing: true });
    expect(fixtureOf(step, "det-rail").slots[0]?.productId).toBe(
      "boss-suede-jacket",
    );
  });
});

describe("step 2 keys: a selected fixture", () => {
  it("moves with the arrows and does not scroll the page", async () => {
    const step = await mount([rail()]);
    act(() => {
      step.store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    });
    const x = fixtureOf(step, "det-rail").x;
    expect(press("ArrowRight")).toBe(false);
    expect(fixtureOf(step, "det-rail").x).toBeCloseTo(x + 0.04);
    press("ArrowLeft");
    press("ArrowLeft");
    expect(fixtureOf(step, "det-rail").x).toBeCloseTo(x - 0.04);
  });

  it("moves up and down by the height step", async () => {
    const step = await mount([rail()]);
    act(() => {
      step.store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    });
    // The fixture stands on the bottom edge, so it can only go up first.
    press("ArrowUp");
    const up = fixtureOf(step, "det-rail").y ?? 0;
    press("ArrowUp");
    const higher = fixtureOf(step, "det-rail").y ?? 0;
    expect(higher).toBeCloseTo(up - 0.02);
    press("ArrowDown");
    expect(fixtureOf(step, "det-rail").y ?? 0).toBeCloseTo(up);
  });

  it("deletes an added fixture, and a detected one stays", async () => {
    const step = await mount([rail(), table()]);
    act(() => {
      step.store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    });
    press("Delete");
    expect(step.store.getState().project.fixtures).toHaveLength(2);
    act(() => {
      step.store.getState().select({ fixtureId: "table-1", slotIndex: null });
    });
    press("Backspace");
    expect(step.store.getState().project.fixtures.map((f) => f.id)).toEqual([
      "det-rail",
    ]);
  });

  it("does nothing with a slot selected or nothing selected", async () => {
    const step = await mount([placeProduct(rail(), 0, "boss-suede-jacket")]);
    const x = fixtureOf(step, "det-rail").x;
    press("ArrowRight");
    act(() => {
      step.store.getState().select({ fixtureId: "det-rail", slotIndex: 0 });
    });
    press("ArrowRight");
    expect(fixtureOf(step, "det-rail").x).toBe(x);
    expect(press("ArrowRight")).toBe(true);
  });

  it("leaves a slider its arrows", async () => {
    const step = await mount([rail()]);
    act(() => {
      step.store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    });
    const x = fixtureOf(step, "det-rail").x;
    const slider = document.createElement("div");
    slider.setAttribute("role", "slider");
    document.body.append(slider);
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    slider.remove();
    expect(fixtureOf(step, "det-rail").x).toBe(x);
  });
});
