import {
  SIGN_REACH,
  collectionById,
  defaultSign,
  moveSign,
  signBounds,
  signBox,
  type CollectionId,
  type Sign,
} from "@vm-planner/wall";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGN_STEP } from "../../src/wall/step2/SignLayer.tsx";
import { VIEW_MARGIN } from "../../src/wall/step2/view.ts";
import type { ApiResult } from "../../src/wall/api.ts";
import { createDataTransfer } from "./data-transfer.ts";
import { deferred } from "./fake-api.ts";
import {
  addByDraft,
  exampleOverrides,
  inSidebar,
  mountStep2,
  type Step2,
} from "./step2-mount.tsx";
import { REGION } from "./world.ts";

/** The stage counts the photo as 8:5 until an image has loaded, and none does in a test. */
const PHOTO_ASPECT = 8 / 5;
const LAYER_WIDTH = 1000;
const LAYER_HEIGHT = LAYER_WIDTH / PHOTO_ASPECT;
const capture = vi.fn();

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-sign";
  URL.revokeObjectURL = () => undefined;
  Element.prototype.setPointerCapture = capture;
  Element.prototype.releasePointerCapture = () => undefined;
  capture.mockClear();
});

afterEach(cleanup);

const SIGN: Sign = { x: 0.4, y: 0.3, size: 0.05, shown: true };

const mount = (
  sign: Sign | null = SIGN,
  collectionId?: CollectionId,
): Promise<Step2> =>
  mountStep2({
    ...exampleOverrides(),
    ...(sign === null ? {} : { sign }),
    ...(collectionId === undefined ? {} : { collectionId }),
  });

const signButton = (brand = "BOSS"): HTMLElement =>
  screen.getByRole("button", { name: `Schriftzug «${brand}»` });

const signOf = (step2: Step2): Sign | undefined =>
  step2.store.getState().project.sign;

/** The layer the sign sits in spans the photo: 1000 px wide, 625 px high. */
function sizeLayer(): void {
  const layer = signButton().parentElement;
  if (layer === null) {
    throw new Error("the sign has no layer");
  }
  layer.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: LAYER_WIDTH,
    bottom: LAYER_HEIGHT,
    width: LAYER_WIDTH,
    height: LAYER_HEIGHT,
    toJSON: () => ({}),
  });
}

const at = (x: number, y: number) => ({
  clientX: x,
  clientY: y,
  button: 0,
  buttons: 1,
  pointerId: 1,
});

/** How often the project was replaced from now on. */
const countWrites = (step2: Step2): { readonly count: () => number } => {
  let writes = 0;
  step2.store.subscribe((state, previous) => {
    if (state.project !== previous.project) {
      writes += 1;
    }
  });
  return { count: () => writes };
};

const press = (key: string, init: KeyboardEventInit = {}): boolean =>
  fireEvent.keyDown(signButton(), { key, ...init });

const percentOf = (value: string): number => Number.parseFloat(value);

/**
 * The span inside the button that carries the ink and the mask, so that the ring is not masked.
 * A brand with a plate has the plate's span before it; the ink is drawn last, above the plate.
 */
const inkSpanOf = (button: HTMLElement): HTMLElement => {
  const span = [
    ...button.querySelectorAll<HTMLElement>('span[aria-hidden="true"]'),
  ].at(-1);
  if (span === undefined) {
    throw new Error("the sign has no ink span");
  }
  return span;
};
const inkOf = (button: HTMLElement): string =>
  inkSpanOf(button).style.backgroundColor;

const box = (): HTMLInputElement =>
  within(screen.getByRole("complementary")).getByRole<HTMLInputElement>(
    "checkbox",
    { name: "Schriftzug der Marke zeigen" },
  );

const BOSS_ASPECT = collectionById("boss").wordmark.aspect;

describe("the sign on the stage", () => {
  it("is drawn at signBox's percentages of the photo", async () => {
    await mount();
    const box = signBox(
      SIGN,
      REGION,
      collectionById("boss").wordmark.aspect,
      PHOTO_ASPECT,
    );
    const { style } = signButton();
    expect(percentOf(style.left)).toBeCloseTo(box.left * 100, 3);
    expect(percentOf(style.top)).toBeCloseTo(box.top * 100, 3);
    expect(percentOf(style.width)).toBeCloseTo(box.width * 100, 3);
    expect(percentOf(style.height)).toBeCloseTo(box.height * 100, 3);
  });

  it("is drawn inside the layer that is laid out in photo fractions, after the sketch and before the tint", async () => {
    await mount();
    const button = signButton();
    const layer = button.parentElement;
    expect(screen.getByTestId("photo-layer").contains(layer)).toBe(true);
    const sketch = layer?.querySelector('[data-testid="region"]') ?? null;
    expect(sketch).not.toBeNull();
    if (sketch === null) {
      return;
    }
    expect(
      sketch.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(
      button.compareDocumentPosition(screen.getByTestId("tint-color")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it("carries the ink and the mask on an inner span, so that the button's focus ring is not cut", async () => {
    await mount();
    const button = signButton();
    expect(button.style.backgroundColor).toBe("");
    expect(button.style.maskImage).toBe("");
    const span = inkSpanOf(button);
    expect(span.parentElement).toBe(button);
    expect(span.className).toContain("absolute inset-0");
    expect(span.style.backgroundColor).not.toBe("");
    expect(button.className).toContain("focus-visible:outline");
  });

  it("is not drawn for a hidden sign, nor for a project without one", async () => {
    await mount({ ...SIGN, shown: false });
    expect(screen.queryByRole("button", { name: /^Schriftzug/ })).toBeNull();
    cleanup();
    await mount(null);
    expect(screen.queryByRole("button", { name: /^Schriftzug/ })).toBeNull();
  });

  it("is named and described as the page text says", async () => {
    await mount();
    const button = signButton();
    expect(button.getAttribute("tabindex")).toBe("0");
    const hint = document.getElementById(
      button.getAttribute("aria-describedby") ?? "",
    );
    expect(hint?.textContent).toBe(
      "Ziehen oder Pfeiltasten: verschieben. Plus und Minus: Grösse. Entf: ausblenden.",
    );
  });

  it.each(["boss", "maxmara", "ralphlauren", "akris"] as const)(
    "follows the collection: the wordmark and ink of %s",
    async (id) => {
      await mount(SIGN, id);
      const { brand, wordmark } = collectionById(id);
      const button = signButton(brand);
      expect(button.dataset["wordmark"]).toBe(wordmark.imageUrl);
      const ink = document.createElement("div");
      ink.style.backgroundColor = wordmark.ink;
      expect(inkOf(button)).toBe(ink.style.backgroundColor);
      const box = signBox(SIGN, REGION, wordmark.aspect, PHOTO_ASPECT);
      expect(percentOf(button.style.width)).toBeCloseTo(box.width * 100, 3);
    },
  );

  it("changes with the brand chosen in the sidebar, around the same centre", async () => {
    await mount();
    const centre = (): { x: number; y: number } => {
      const { style } = signButton(
        collectionById(
          screen.queryByRole("button", { name: "Schriftzug «Akris»" }) === null
            ? "boss"
            : "akris",
        ).brand,
      );
      return {
        x: percentOf(style.left) + percentOf(style.width) / 2,
        y: percentOf(style.top) + percentOf(style.height) / 2,
      };
    };
    const before = centre();
    fireEvent.click(inSidebar().getByRole("radio", { name: "Akris" }));
    const after = centre();
    expect(signButton("Akris").dataset["wordmark"]).toBe(
      "/wall/brand/akris.svg",
    );
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
  });

  it("keeps SIGN_REACH within what the stage shows", () => {
    expect(SIGN_REACH).toBeLessThanOrEqual(VIEW_MARGIN);
  });
});

describe("the sign, by the pointer", () => {
  it("moves with the pointer, previews locally and commits once when the pointer goes up", async () => {
    const step2 = await mount();
    sizeLayer();
    const writes = countWrites(step2);
    const button = signButton();
    fireEvent.pointerDown(button, at(100, 100));
    expect(capture).toHaveBeenCalledWith(1);
    fireEvent.pointerMove(button, at(140, 100));
    fireEvent.pointerMove(button, at(180, 100));
    // Mid-drag the box moves on the stage, the stored sign does not.
    expect(signOf(step2)).toEqual(SIGN);
    expect(writes.count()).toBe(0);
    const box = signBox(
      { ...SIGN, x: SIGN.x + 0.08 },
      REGION,
      collectionById("boss").wordmark.aspect,
      PHOTO_ASPECT,
    );
    expect(percentOf(button.style.left)).toBeCloseTo(box.left * 100, 3);
    fireEvent.pointerUp(button, at(180, 100));
    expect(writes.count()).toBe(1);
    expect(signOf(step2)?.x).toBeCloseTo(SIGN.x + 0.08, 9);
    expect(signOf(step2)?.y).toBe(SIGN.y);
    expect(signOf(step2)?.size).toBe(SIGN.size);
    // The vertical part is read against the layer's height.
    fireEvent.pointerDown(button, at(500, 100));
    fireEvent.pointerMove(button, at(500, 100 + LAYER_HEIGHT * 0.1));
    fireEvent.pointerUp(button, at(500, 100 + LAYER_HEIGHT * 0.1));
    expect(signOf(step2)?.y).toBeCloseTo(SIGN.y + 0.1, 9);
  });

  it("is one undo step", async () => {
    const step2 = await mount();
    sizeLayer();
    const button = signButton();
    fireEvent.pointerDown(button, at(100, 100));
    fireEvent.pointerMove(button, at(180, 100));
    fireEvent.pointerUp(button, at(180, 100));
    expect(step2.store.getState().history.past).toHaveLength(1);
    act(() => {
      step2.store.getState().undo();
    });
    expect(signOf(step2)).toEqual(SIGN);
  });

  it("commits nothing for a move of 4 px or less", async () => {
    const step2 = await mount();
    sizeLayer();
    const writes = countWrites(step2);
    const button = signButton();
    const left = button.style.left;
    fireEvent.pointerDown(button, at(100, 100));
    fireEvent.pointerMove(button, at(103, 100));
    fireEvent.pointerMove(button, at(100, 104));
    expect(button.style.left).toBe(left);
    fireEvent.pointerUp(button, at(100, 104));
    expect(writes.count()).toBe(0);
    expect(signOf(step2)).toEqual(SIGN);
    expect(button.style.left).toBe(left);
  });

  it("keeps the sign inside what signBox allows, however far the pointer goes", async () => {
    const step2 = await mount();
    sizeLayer();
    const button = signButton();
    fireEvent.pointerDown(button, at(500, 300));
    fireEvent.pointerMove(button, at(-5000, 5000));
    fireEvent.pointerUp(button, at(-5000, 5000));
    const sign = signOf(step2);
    const box = signBox(
      sign ?? SIGN,
      REGION,
      collectionById("boss").wordmark.aspect,
      PHOTO_ASPECT,
    );
    expect(box.left).toBeCloseTo(REGION.x - SIGN_REACH, 9);
    expect(box.top + box.height).toBeCloseTo(REGION.y + REGION.height, 9);
    expect(sign?.x).toBeCloseTo(box.left + box.width / 2, 9);
    expect(sign?.y).toBeCloseTo(box.top + box.height / 2, 9);
  });

  it("commits nothing for a cancelled drag", async () => {
    const step2 = await mount();
    sizeLayer();
    const writes = countWrites(step2);
    const button = signButton();
    fireEvent.pointerDown(button, at(100, 100));
    fireEvent.pointerMove(button, at(300, 100));
    fireEvent.pointerCancel(button, at(300, 100));
    expect(writes.count()).toBe(0);
    expect(signOf(step2)).toEqual(SIGN);
  });

  it("clears the fixture selection when it is pressed", async () => {
    const step2 = await mount();
    act(() => {
      step2.store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    });
    expect(step2.store.getState().selection).not.toBeNull();
    fireEvent.pointerDown(signButton(), at(100, 100));
    expect(step2.store.getState().selection).toBeNull();
  });

  it("takes no pointer while a fixture draft is open", async () => {
    const step2 = await mount();
    sizeLayer();
    act(() => {
      step2.store.getState().startDraft("table");
    });
    const writes = countWrites(step2);
    const button = signButton();
    expect(button.className).toContain("pointer-events-none");
    fireEvent.pointerDown(button, at(100, 100));
    fireEvent.pointerMove(button, at(300, 100));
    fireEvent.pointerUp(button, at(300, 100));
    expect(capture).not.toHaveBeenCalled();
    expect(writes.count()).toBe(0);
  });

  it("takes no pointer while the AI stocks the wall", async () => {
    const answer =
      deferred<ApiResult<{ placements: never[]; notes: never[] }>>();
    const step2 = await mountStep2(
      { ...exampleOverrides(), sign: SIGN },
      { arrange: () => answer.promise },
    );
    sizeLayer();
    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = step2.store.getState().arrange();
    });
    const button = signButton();
    expect(button.className).toContain("pointer-events-none");
    fireEvent.pointerDown(button, at(100, 100));
    fireEvent.pointerMove(button, at(300, 100));
    fireEvent.pointerUp(button, at(300, 100));
    expect(capture).not.toHaveBeenCalled();
    expect(signOf(step2)).toEqual(SIGN);
    await act(async () => {
      answer.resolve({ ok: true, value: { placements: [], notes: [] } });
      await running;
    });
  });
});

describe("the sign, by keys", () => {
  it.each([
    ["ArrowLeft", { x: SIGN.x - SIGN_STEP, y: SIGN.y }],
    ["ArrowRight", { x: SIGN.x + SIGN_STEP, y: SIGN.y }],
    ["ArrowUp", { x: SIGN.x, y: SIGN.y - SIGN_STEP }],
    ["ArrowDown", { x: SIGN.x, y: SIGN.y + SIGN_STEP }],
  ] as const)("moves by %s by %s", async (key, to) => {
    const step2 = await mount();
    press(key);
    expect(signOf(step2)?.x).toBeCloseTo(to.x, 9);
    expect(signOf(step2)?.y).toBeCloseTo(to.y, 9);
    expect(signOf(step2)?.size).toBe(SIGN.size);
  });

  it("takes arrows in a row as one undo step", async () => {
    const step2 = await mount();
    press("ArrowRight");
    press("ArrowRight");
    press("ArrowDown");
    expect(step2.store.getState().history.past).toHaveLength(1);
    act(() => {
      step2.store.getState().undo();
    });
    expect(signOf(step2)).toEqual(SIGN);
  });

  it("scales by 1.1 with plus (and equals), and back with minus", async () => {
    const step2 = await mount();
    press("+");
    expect(signOf(step2)?.size).toBeCloseTo(SIGN.size * 1.1, 9);
    press("-");
    expect(signOf(step2)?.size).toBeCloseTo(SIGN.size, 9);
    press("=");
    expect(signOf(step2)?.size).toBeCloseTo(SIGN.size * 1.1, 9);
    press("-");
    press("-");
    expect(signOf(step2)?.size).toBeCloseTo(SIGN.size / 1.1, 9);
  });

  it("keeps the size within its limits", async () => {
    const step2 = await mount({ ...SIGN, size: 0.115 });
    press("+");
    press("+");
    expect(signOf(step2)?.size).toBe(0.12);
    cleanup();
    const small = await mount({ ...SIGN, size: 0.021 });
    press("-");
    press("-");
    expect(signOf(small)?.size).toBe(0.02);
  });

  it("keeps the stored centre where it is drawn when the size grows past the bounds", async () => {
    const step2 = await mount({ ...SIGN, x: 0.1, size: 0.1 });
    press("+");
    const sign = signOf(step2);
    const box = signBox(
      sign ?? SIGN,
      REGION,
      collectionById("boss").wordmark.aspect,
      PHOTO_ASPECT,
    );
    expect(sign?.x).toBeCloseTo(box.left + box.width / 2, 9);
  });

  it.each(["Delete", "Backspace"])(
    "hides the sign with %s and keeps its place, as its own undo step",
    async (key) => {
      const step2 = await mount();
      press("ArrowRight");
      press(key);
      expect(signOf(step2)?.shown).toBe(false);
      expect(signOf(step2)?.x).toBeCloseTo(SIGN.x + SIGN_STEP, 9);
      expect(screen.queryByRole("button", { name: /^Schriftzug/ })).toBeNull();
      expect(step2.store.getState().history.past).toHaveLength(2);
    },
  );

  it("ignores other keys, and keys with Ctrl, Meta or Alt", async () => {
    const step2 = await mount();
    const writes = countWrites(step2);
    expect(press("a")).toBe(true);
    expect(press("ArrowRight", { ctrlKey: true })).toBe(true);
    expect(press("-", { metaKey: true })).toBe(true);
    expect(press("Delete", { altKey: true })).toBe(true);
    expect(writes.count()).toBe(0);
  });

  it("leaves a selected fixture where it is: an arrow on the focused sign moves the sign", async () => {
    const step2 = await mount();
    const rail = (): number | undefined =>
      step2.store
        .getState()
        .project.fixtures.find(({ id }) => id === "det-rail")?.x;
    act(() => {
      step2.store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    });
    const railBefore = rail();
    expect(railBefore).toBeDefined();
    const notPrevented = press("ArrowRight");
    expect(notPrevented).toBe(false);
    expect(rail()).toBe(railBefore);
    expect(signOf(step2)?.x).toBeCloseTo(SIGN.x + SIGN_STEP, 9);
    // The same key elsewhere still moves the fixture.
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(rail()).not.toBe(railBefore);
    expect(signOf(step2)?.x).toBeCloseTo(SIGN.x + SIGN_STEP, 9);
  });

  it("takes no key while a fixture draft is open", async () => {
    const step2 = await mount();
    act(() => {
      step2.store.getState().startDraft("table");
    });
    const button = signButton();
    expect(button.getAttribute("tabindex")).toBe("-1");
    press("ArrowRight");
    press("Delete");
    expect(signOf(step2)).toEqual(SIGN);
  });
});

describe("the default sign", () => {
  it("is what the first tick of a project without one writes", () => {
    expect(defaultSign(REGION)).toEqual({
      x: REGION.x + REGION.width / 2,
      y: REGION.y + REGION.height / 10,
      size: 0.05,
      shown: true,
    });
  });
});

describe("the sign, hiding by key", () => {
  it.each(["Delete", "Backspace"])(
    "hands the focus to the tick box when %s hides it",
    async (key) => {
      const step2 = await mount();
      signButton().focus();
      press(key);
      expect(signOf(step2)?.shown).toBe(false);
      expect(screen.queryByRole("button", { name: /^Schriftzug/ })).toBeNull();
      expect(document.activeElement).toBe(box());
      expect(box().id).toBe("sign-shown");
    },
  );

  /** An added fixture on the wall and selected, the sign focused without a pointer press. */
  async function withAddedFixtureSelected(): Promise<{
    readonly step2: Step2;
    readonly fixtures: () => number;
  }> {
    const step2 = await mount();
    await addByDraft(userEvent.setup(), "Kleiderstange");
    const added = step2.store
      .getState()
      .project.fixtures.find(({ origin }) => origin === "added");
    if (added === undefined) {
      throw new Error("no added fixture");
    }
    act(() => {
      step2.store.getState().select({ fixtureId: added.id, slotIndex: null });
    });
    return {
      step2,
      fixtures: () => step2.store.getState().project.fixtures.length,
    };
  }

  it("does not let a second Delete remove the selected fixture", async () => {
    const { step2, fixtures } = await withAddedFixtureSelected();
    const count = fixtures();
    signButton().focus();
    press("Delete");
    expect(signOf(step2)?.shown).toBe(false);
    expect(fixtures()).toBe(count);
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Delete",
      repeat: true,
    });
    expect(fixtures()).toBe(count);
  });

  it("still lets Delete on the page remove the selected fixture, where no sign is involved", async () => {
    const { fixtures } = await withAddedFixtureSelected();
    const count = fixtures();
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(fixtures()).toBe(count - 1);
  });

  it("takes the hiding back with Ctrl+Z while the tick box has the focus", async () => {
    const step2 = await mount();
    signButton().focus();
    press("Delete");
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "z",
      ctrlKey: true,
    });
    expect(signOf(step2)).toEqual(SIGN);
    const shown = signButton();
    const drawn = signBox(SIGN, REGION, BOSS_ASPECT, PHOTO_ASPECT);
    expect(percentOf(shown.style.left)).toBeCloseTo(drawn.left * 100, 3);
    expect(percentOf(shown.style.top)).toBeCloseTo(drawn.top * 100, 3);
  });

  it("undoes the first tick with Ctrl+Z from the tick box, and keeps Ctrl+Z for a text field", async () => {
    const step2 = await mount(null);
    fireEvent.click(box());
    expect(signOf(step2)?.shown).toBe(true);
    const field = document.createElement("input");
    field.type = "text";
    document.body.append(field);
    fireEvent.keyDown(field, { key: "z", ctrlKey: true });
    field.remove();
    expect(signOf(step2)?.shown).toBe(true);
    box().focus();
    fireEvent.keyDown(box(), { key: "z", ctrlKey: true });
    expect(signOf(step2)).toBeUndefined();
    expect(screen.queryByRole("button", { name: /^Schriftzug/ })).toBeNull();
  });
});

describe("the sign, when it is removed or changed during a drag", () => {
  const leftOf = (button: HTMLElement): number => percentOf(button.style.left);
  const storedLeft = (step2: Step2): number =>
    signBox(signOf(step2) ?? SIGN, REGION, BOSS_ASPECT, PHOTO_ASPECT).left *
    100;

  it("draws no stale preview when the sign comes back after Delete and Ctrl+Z", async () => {
    const step2 = await mount();
    sizeLayer();
    fireEvent.pointerDown(signButton(), at(100, 100));
    fireEvent.pointerMove(signButton(), at(180, 100));
    press("Delete");
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "z",
      ctrlKey: true,
    });
    const back = signButton();
    expect(leftOf(back)).toBeCloseTo(storedLeft(step2), 3);
    // A pointer that moves over the sign with no button held does not drag it.
    fireEvent.pointerMove(back, { ...at(300, 100), buttons: 0 });
    expect(leftOf(back)).toBeCloseTo(storedLeft(step2), 3);
  });

  /** The first tick undone with the pointer down on the sign, then redone. */
  async function redoneAfterUndoMidDrag(): Promise<Step2> {
    const step2 = await mount(null);
    fireEvent.click(box());
    sizeLayer();
    fireEvent.pointerDown(signButton(), at(100, 100));
    fireEvent.pointerMove(signButton(), at(180, 100));
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(screen.queryByRole("button", { name: /^Schriftzug/ })).toBeNull();
    fireEvent.keyDown(document.body, {
      key: "z",
      ctrlKey: true,
      shiftKey: true,
    });
    return step2;
  }

  it("draws no stale preview when the first tick is undone and redone", async () => {
    const step2 = await redoneAfterUndoMidDrag();
    const back = signButton();
    expect(leftOf(back)).toBeCloseTo(storedLeft(step2), 3);
    fireEvent.pointerMove(back, { ...at(300, 100), buttons: 0 });
    expect(leftOf(back)).toBeCloseTo(storedLeft(step2), 3);
  });

  it("answers an arrow key again after that", async () => {
    const step2 = await redoneAfterUndoMidDrag();
    const before = leftOf(signButton());
    fireEvent.keyDown(signButton(), { key: "ArrowRight" });
    expect(leftOf(signButton()) - before).toBeCloseTo(SIGN_STEP * 100, 3);
    expect(signOf(step2)?.shown).toBe(true);
  });

  it("ends the drag when the store changes the sign: plus mid-drag, then the pointer goes up", async () => {
    const step2 = await mount();
    sizeLayer();
    const writes = countWrites(step2);
    const button = signButton();
    fireEvent.pointerDown(button, at(100, 100));
    fireEvent.pointerMove(button, at(180, 100));
    press("+");
    fireEvent.pointerUp(button, at(180, 100));
    expect(writes.count()).toBe(1);
    expect(signOf(step2)?.size).toBeCloseTo(SIGN.size * 1.1, 9);
    expect(signOf(step2)?.x).toBeCloseTo(SIGN.x, 9);
    expect(signOf(step2)?.y).toBeCloseTo(SIGN.y, 9);
  });
});

describe("the sign, from where it is drawn", () => {
  const bounds = signBounds(REGION);
  /** A stored centre that lies outside the box `signBox` draws. */
  const outside = (x: number, size: number): Sign => ({
    x,
    y: 0.3,
    size,
    shown: true,
  });
  const drawnOf = (sign: Sign): Sign =>
    moveSign(sign, sign, REGION, BOSS_ASPECT, PHOTO_ASPECT);

  it("starts an arrow key from the drawn centre", async () => {
    const stored = outside(bounds.left, 0.12);
    const drawn = drawnOf(stored);
    expect(drawn.x - stored.x).toBeGreaterThan(SIGN_STEP);
    const step2 = await mount(stored);
    press("ArrowRight");
    const expected = moveSign(
      drawn,
      { x: drawn.x + SIGN_STEP, y: drawn.y },
      REGION,
      BOSS_ASPECT,
      PHOTO_ASPECT,
    );
    expect(signOf(step2)?.x).toBeCloseTo(expected.x, 9);
    expect(signOf(step2)?.x).toBeCloseTo(drawn.x + SIGN_STEP, 9);
  });

  it("starts a drag from the drawn centre, with no dead zone to the left", async () => {
    const stored = outside(bounds.left, 0.12);
    const drawn = drawnOf(stored);
    const step2 = await mount(stored);
    sizeLayer();
    const button = signButton();
    fireEvent.pointerDown(button, at(100, 100));
    fireEvent.pointerMove(button, at(110, 100));
    fireEvent.pointerUp(button, at(110, 100));
    expect(signOf(step2)?.x).toBeCloseTo(drawn.x + 10 / LAYER_WIDTH, 9);
  });

  it("starts a drag from the drawn centre, with no dead zone to the right", async () => {
    const stored = outside(bounds.left + bounds.width, 0.05);
    const drawn = drawnOf(stored);
    expect(stored.x - drawn.x).toBeGreaterThan(10 / LAYER_WIDTH);
    const step2 = await mount(stored);
    sizeLayer();
    const button = signButton();
    fireEvent.pointerDown(button, at(500, 100));
    fireEvent.pointerMove(button, at(490, 100));
    fireEvent.pointerUp(button, at(490, 100));
    expect(signOf(step2)?.x).toBeCloseTo(drawn.x - 10 / LAYER_WIDTH, 9);
  });
});

describe("the sign, while a piece is carried", () => {
  const product = (): HTMLElement =>
    within(
      within(screen.getByRole("complementary")).getByRole("list", {
        name: "Kollektion · BOSS",
      }),
    ).getAllByRole("button")[0] as HTMLElement;

  it("takes no pointer during a native drag, so that a drop reaches the slot under it, and keeps its key", async () => {
    await mount();
    expect(signButton().className).not.toContain("pointer-events-none");
    fireEvent.dragStart(product(), { dataTransfer: createDataTransfer() });
    expect(signButton().className).toContain("pointer-events-none");
    expect(signButton().getAttribute("tabindex")).toBe("0");
    fireEvent.dragEnd(product(), { dataTransfer: createDataTransfer() });
    expect(signButton().className).not.toContain("pointer-events-none");
  });

  it("stays pointer-active while a product is only hovered", async () => {
    await mount();
    fireEvent.mouseEnter(product());
    expect(signButton().className).not.toContain("pointer-events-none");
    expect(signButton().getAttribute("tabindex")).toBe("0");
  });
});
