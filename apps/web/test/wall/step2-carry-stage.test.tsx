import { EXAMPLE_PROJECT } from "@vm-planner/wall";
import { cleanup, fireEvent, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tagText } from "../../src/wall/step2/labels.ts";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-carry";
  URL.revokeObjectURL = () => undefined;
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = () => undefined;
});

afterEach(cleanup);

const RAIL_SLOT = "Kleiderstange, Abschnitt 4: leer";
const COAT_SLOT = "Kleiderstange, Abschnitt 1: Veloursjacke Malbano";
const SHELF_SLOT = "Regal, Boden 2, Platz 1: Polo-Pullover Lancione";
const MANNEQUIN_SLOT = "Schaufensterpuppe, Unterteil: Hose Kaiton";
const RAIL = "det-rail";
const SHELF = "det-shelf";
const MANNEQUIN = "added-mannequin";

const slot = (name: string): HTMLElement =>
  inMain().getByRole("button", { name });
const region = (): HTMLElement => inMain().getByTestId("region");
const mainCanvas = (): HTMLElement => inMain().getByTestId("sketch-picture");
const tagLayer = (): HTMLElement => {
  const layer = region().querySelector<HTMLElement>("[data-tags]");
  if (layer === null) {
    throw new Error("no tag layer");
  }
  return layer;
};
const fixtureEl = (id: string): HTMLElement => {
  const element = region().querySelector<HTMLElement>(`[data-fixture="${id}"]`);
  if (element === null) {
    throw new Error(`no fixture ${id}`);
  }
  return element;
};
const tagButton = (id: string): HTMLElement => {
  const fixture = EXAMPLE_PROJECT.fixtures.find((f) => f.id === id);
  if (fixture === undefined) {
    throw new Error(`no fixture ${id}`);
  }
  return within(tagLayer()).getByRole("button", { name: tagText(fixture) });
};
const tagOf = (id: string): HTMLElement => {
  const wrapper = tagButton(id).parentElement;
  if (wrapper === null) {
    throw new Error("a tag without a wrapper");
  }
  return wrapper;
};

const IDS = EXAMPLE_PROJECT.fixtures.map(({ id }) => id);
const fadedFixtures = (): string[] =>
  IDS.filter((id) => fixtureEl(id).hasAttribute("data-faded"));
const fadedTags = (): string[] =>
  IDS.filter((id) => tagOf(id).hasAttribute("data-faded"));
const everythingBut = (id: string): string[] => IDS.filter((x) => x !== id);
const levels = (): Record<string, string> =>
  Object.fromEntries(IDS.map((id) => [id, fixtureEl(id).style.zIndex]));

const expectNothingFaded = (): void => {
  expect(fadedFixtures()).toEqual([]);
  expect(fadedTags()).toEqual([]);
  expect(mainCanvas().hasAttribute("data-faded")).toBe(false);
};

const expectOnlyFocus = (id: string): void => {
  expect(fadedFixtures()).toEqual(everythingBut(id));
  expect(fadedTags()).toEqual(everythingBut(id));
};

describe("step 2: pointing at rest", () => {
  it("fades the places and tags of every other fixture when the pointer is on a place, and reorders nothing", async () => {
    await mountStep2();
    const before = levels();
    expectNothingFaded();

    fireEvent.pointerOver(slot(RAIL_SLOT));

    expectOnlyFocus(RAIL);
    expect(levels()).toEqual(before);
    expect(mainCanvas().hasAttribute("data-faded")).toBe(false);

    fireEvent.pointerOut(slot(RAIL_SLOT));
    expectNothingFaded();
  });

  it("does the same for the pointer on a fixture's tag", async () => {
    await mountStep2();
    const before = levels();
    const button = tagButton(SHELF);

    fireEvent.pointerOver(button);

    expectOnlyFocus(SHELF);
    expect(levels()).toEqual(before);

    fireEvent.pointerOut(button);
    expectNothingFaded();
  });

  it("fades the others for a selected place when the pointer is off the sketch", async () => {
    await mountStep2();
    fireEvent.click(slot(RAIL_SLOT));
    expectOnlyFocus(RAIL);
    // The pointer on another fixture takes the focus, off it the selection has it back.
    fireEvent.pointerOver(slot(SHELF_SLOT));
    expectOnlyFocus(SHELF);
    fireEvent.pointerOut(slot(SHELF_SLOT));
    expectOnlyFocus(RAIL);
  });

  it("forgets the pointer on a fixture that is removed under it", async () => {
    const step2 = await mountStep2();
    fireEvent.click(tagButton(MANNEQUIN));
    fireEvent.pointerOver(tagButton(MANNEQUIN));
    expectOnlyFocus(MANNEQUIN);

    // No pointerleave comes for an element that unmounts, so the pointer is still "on" it.
    fireEvent.keyDown(document.body, { key: "Delete" });

    expect(
      step2.store
        .getState()
        .project.fixtures.some(({ id }) => id === MANNEQUIN),
    ).toBe(false);
    expect(region().querySelector(`[data-fixture="${MANNEQUIN}"]`)).toBeNull();
    expect(region().querySelector("[data-faded]")).toBeNull();
  });
});

describe("step 2: carrying a piece", () => {
  const product = (name: RegExp): HTMLElement =>
    within(
      inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
    ).getByRole("button", { name });

  it("makes only slots take the pointer from the lift to the end, and fades nothing", async () => {
    await mountStep2();
    const dataTransfer = createDataTransfer();
    fireEvent.click(slot(RAIL_SLOT));
    expect(region().hasAttribute("data-carrying")).toBe(false);

    fireEvent.dragStart(product(/Hemd Hank/), { dataTransfer });
    expect(region().hasAttribute("data-carrying")).toBe(true);
    // A place is selected and another is pointed at, and still every place shows.
    expectNothingFaded();
    fireEvent.pointerOver(slot(SHELF_SLOT));
    expectNothingFaded();

    fireEvent.dragEnd(product(/Hemd Hank/), { dataTransfer });
    expect(region().hasAttribute("data-carrying")).toBe(false);
    // The pointer position from during the carry is forgotten, and the selection has the focus again.
    expectOnlyFocus(RAIL);
  });

  it("reaches nothing for a garment over its own slot", async () => {
    await mountStep2();
    const atRest = levels();
    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(slot(COAT_SLOT), { dataTransfer });
    expect(region().hasAttribute("data-carrying")).toBe(true);
    fireEvent.dragEnter(slot(COAT_SLOT), { dataTransfer });
    fireEvent.dragOver(slot(COAT_SLOT), { dataTransfer });
    expectNothingFaded();
    expect(levels()).toEqual(atRest);
  });

  it("brings the fixture reached last in front of all, fades the rest, and clears it at the end", async () => {
    await mountStep2();
    const atRest = levels();
    const dataTransfer = createDataTransfer();
    const source = slot(COAT_SLOT);
    const shelf = slot(SHELF_SLOT);
    const mannequin = slot(MANNEQUIN_SLOT);
    fireEvent.dragStart(source, { dataTransfer });

    fireEvent.dragEnter(shelf, { dataTransfer });
    const top = (id: string): void => {
      const level = Number(fixtureEl(id).style.zIndex);
      for (const other of everythingBut(id)) {
        expect(level).toBeGreaterThan(Number(fixtureEl(other).style.zIndex));
      }
      expect(level).toBeLessThan(Number(tagLayer().style.zIndex));
      expectOnlyFocus(id);
      expect(mainCanvas().hasAttribute("data-faded")).toBe(true);
    };
    top(SHELF);

    // Between slots and outside the sketch it stays reached.
    fireEvent.dragLeave(shelf, { dataTransfer });
    top(SHELF);

    fireEvent.dragEnter(mannequin, { dataTransfer });
    top(MANNEQUIN);

    // Back over its own slot, its own fixture is reached, since something was reached.
    fireEvent.dragEnter(source, { dataTransfer });
    top(RAIL);

    fireEvent.dragEnd(source, { dataTransfer });
    expectNothingFaded();
    expect(region().hasAttribute("data-carrying")).toBe(false);
    expect(Number(fixtureEl(RAIL).style.zIndex)).toBeLessThan(
      Number(tagLayer().style.zIndex),
    );
    expect(levels()).toEqual(atRest);
  });

  it("clears the reach with the drop", async () => {
    await mountStep2();
    const dataTransfer = createDataTransfer();
    const source = slot(COAT_SLOT);
    const target = slot(SHELF_SLOT);
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragEnter(target, { dataTransfer });
    expect(mainCanvas().hasAttribute("data-faded")).toBe(true);

    fireEvent.drop(target, { dataTransfer });

    // The drop selects its slot: the shelf is the focus at rest, and nothing stands above it.
    expect(region().hasAttribute("data-carrying")).toBe(false);
    expect(mainCanvas().hasAttribute("data-faded")).toBe(false);
    expect(Math.max(...Object.values(levels()).map(Number))).toBe(
      Number(fixtureEl(SHELF).style.zIndex),
    );
    expect(Number(fixtureEl(SHELF).style.zIndex)).toBeLessThan(
      Number(tagLayer().style.zIndex) - 1,
    );
  });

  it("reaches the fixture of a slot a product from the collection enters", async () => {
    await mountStep2();
    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(product(/Hemd Hank/), { dataTransfer });
    fireEvent.dragEnter(slot(RAIL_SLOT), { dataTransfer });
    expectOnlyFocus(RAIL);
    fireEvent.dragEnd(product(/Hemd Hank/), { dataTransfer });
    expectNothingFaded();
  });
});

describe("step 2: moving a fixture", () => {
  const at = (x: number) => ({
    clientX: x,
    clientY: 100,
    button: 0,
    buttons: 1,
    pointerId: 1,
  });

  it("keeps the moved fixture in focus when the pointer capture ends the hover, and after the release", async () => {
    await mountStep2();
    const box = region();
    box.getBoundingClientRect = () => ({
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
    const tag = tagButton(RAIL);

    fireEvent.pointerOver(tag);
    fireEvent.pointerDown(tag, at(100));
    fireEvent.pointerMove(box, at(125));
    fireEvent.pointerMove(box, at(150));
    // The capture sends the pointer's leave to the tag, and still only the moved fixture shows.
    fireEvent.pointerOut(tag);
    expectOnlyFocus(RAIL);

    fireEvent.pointerUp(box, at(150));
    expectNothingFaded();
  });
});
