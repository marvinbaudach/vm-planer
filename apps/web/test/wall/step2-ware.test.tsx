import { act, cleanup, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { percent } from "../../src/wall/step2/css.ts";
import { viewOf } from "../../src/wall/step2/view.ts";
import { planSketch } from "../../src/wall/step3/sketch-layout.ts";
import { paintSketch } from "../../src/wall/step3/sketch-paint.ts";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";
import { COLLECTION } from "./test-collection.ts";

// What the picture holds and paints is tested elsewhere; here only what it is handed counts.
vi.mock("../../src/wall/step3/sketch-paint.ts", () => ({
  paintSketch: vi.fn(),
}));
vi.mock("../../src/wall/step3/sketch-layout.ts", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../src/wall/step3/sketch-layout.ts")
    >();
  return { ...actual, planSketch: vi.fn(actual.planSketch) };
});

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-ware";
  URL.revokeObjectURL = () => undefined;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Lets the picture paint in jsdom, which has no canvas: it is handed its plans, the mock paints. */
function letPictureRun(): void {
  vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("none")));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("none")));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    (() => ({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  );
}

/** What the picture was last handed for the rail's slot at `index`. */
const handedSlot = (index: number) =>
  vi
    .mocked(planSketch)
    .mock.calls.at(-1)?.[0]
    .fixtures.find(({ id }) => id === "det-rail")?.slots[index];

const EMPTY_SLOT = "Kleiderstange, Abschnitt 4: leer";

const slot = (name: string): HTMLElement =>
  inMain().getByRole("button", { name });
const tile = (name: RegExp): HTMLElement =>
  within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name });
const ghostIn = (element: HTMLElement): HTMLElement | null =>
  element.querySelector('[data-ware="ghost"]');
const photoOf = (id: string): string =>
  COLLECTION.find((product) => product.id === id)?.imageUrl ?? "";

describe("step 2: the stage shows the frame", () => {
  it("lays the photo out so that the frame and its margin fill the stage", async () => {
    const step2 = await mountStep2();
    const { region } = step2.store.getState().project;
    if (region === null) {
      throw new Error("no frame");
    }
    const view = viewOf(region);
    const layer = document.querySelector<HTMLElement>(
      '[data-testid="photo-layer"]',
    );
    expect(parseFloat(layer?.style.left ?? "")).toBeCloseTo(
      parseFloat(percent(-view.x / view.width)),
      3,
    );
    expect(parseFloat(layer?.style.top ?? "")).toBeCloseTo(
      parseFloat(percent(-view.y / view.height)),
      3,
    );
    expect(parseFloat(layer?.style.width ?? "")).toBeCloseTo(
      parseFloat(percent(1 / view.width)),
      3,
    );
    expect(parseFloat(layer?.style.height ?? "")).toBeCloseTo(
      parseFloat(percent(1 / view.height)),
      3,
    );
    // The sketch still sits at the frame's own percentages of the photo.
    const box = document.querySelector<HTMLElement>('[data-testid="region"]');
    expect(parseFloat(box?.style.left ?? "")).toBeCloseTo(region.x * 100, 3);
    expect(parseFloat(box?.style.width ?? "")).toBeCloseTo(
      region.width * 100,
      3,
    );
  });

  it("clips what lies outside the view and dims the ground around the frame", async () => {
    await mountStep2();
    const stage = document.querySelector<HTMLElement>(
      '[data-testid="stage-view"]',
    );
    expect(stage?.className).toContain("overflow-hidden");
    expect(stage?.style.aspectRatio).not.toBe("");
    const dim = document.querySelector<HTMLElement>(
      '[data-testid="frame-dim"]',
    );
    expect(dim?.className).toContain("pointer-events-none");
    expect(dim?.style.boxShadow).not.toBe("");
  });
});

/** Lifts the garment of a slot, as a drag from it does; the slot then shows it see-through. */
const lift = (name: string): void => {
  fireEvent.dragStart(slot(name), { dataTransfer: createDataTransfer() });
};

describe("step 2: the ware in the slots", () => {
  it("draws no piece in an occupied slot: the picture under the sketch does", async () => {
    await mountStep2();
    const rail = slot("Kleiderstange, Abschnitt 1: Veloursjacke Malbano");
    expect(rail.querySelector("img")).toBeNull();
    expect(rail.querySelector("[data-ware]")).toBeNull();
    expect(document.querySelector("[data-ware]")).toBeNull();
    expect(rail.getAttribute("aria-label")).toBe(
      "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
    );
    expect(
      tile(/Veloursjacke Malbano/)
        .querySelector("img")
        ?.getAttribute("src"),
    ).toBe(photoOf("boss-suede-jacket"));
  });

  it("shows the carried garment as one photo per piece for a stack, and over the whole slot when worn", async () => {
    await mountStep2();
    const stackName = "Regal, Boden 2, Platz 1: Polo-Pullover Lancione";
    lift(stackName);
    const stack = slot(stackName);
    expect(stack.querySelector('[data-ware="lifted"]')).not.toBeNull();
    expect(stack.querySelectorAll("img")).toHaveLength(3);
    fireEvent.dragEnd(stack, { dataTransfer: createDataTransfer() });

    const wornName = "Schaufensterpuppe, Oberteil: Polo Pallas";
    lift(wornName);
    const worn = slot(wornName);
    expect(worn.querySelectorAll("img")).toHaveLength(1);
    expect(worn.querySelector("img")?.getAttribute("src")).toBe(
      photoOf("boss-polo"),
    );
  });

  it("draws an empty slot without a photo", async () => {
    await mountStep2();
    expect(slot(EMPTY_SLOT).querySelector("img")).toBeNull();
  });

  it("falls back to the product's colour when the carried garment's photo does not load", async () => {
    await mountStep2();
    const name = "Kleiderstange, Abschnitt 1: Veloursjacke Malbano";
    lift(name);
    const rail = slot(name);
    const photo = rail.querySelector("img");
    if (photo === null) {
      throw new Error("no photo");
    }
    fireEvent.error(photo);
    expect(rail.querySelector("img")).toBeNull();
    const bar = rail.querySelector<HTMLElement>("[data-ware] > span");
    expect(bar?.style.backgroundColor).toBe("rgb(50, 33, 25)");
  });
});

describe("step 2: where a product would land", () => {
  it("draws a ghost and rings the selected slot while a tile of the collection is hovered", async () => {
    const user = userEvent.setup();
    await mountStep2();
    const target = slot(EMPTY_SLOT);
    await user.click(target);
    expect(ghostIn(target)).toBeNull();
    const idle = target.className;

    await user.hover(tile(/Hemd Hank/));
    const ghost = ghostIn(target);
    expect(ghost?.querySelector("img")?.getAttribute("src")).toBe(
      photoOf("boss-shirt"),
    );
    expect(target.className).toContain("outline-4");
    expect(idle).not.toContain("outline-4");
    // Nothing else shows it.
    expect(document.querySelectorAll('[data-ware="ghost"]')).toHaveLength(1);

    await user.unhover(tile(/Hemd Hank/));
    expect(ghostIn(target)).toBeNull();
    expect(target.className).not.toContain("outline-4");
  });

  it("shows it for a focused tile too, and shows the display the click would give", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.click(slot("Kleiderstange, Abschnitt 3: Anzughose Huge"));
    act(() => {
      tile(/Anzugsakko Huge/).focus();
    });
    // An occupied slot keeps its display: the blazer hangs from the side.
    const ghost = ghostIn(slot("Kleiderstange, Abschnitt 3: Anzughose Huge"));
    expect(ghost).not.toBeNull();
    expect(ghost?.querySelector("img")?.getAttribute("src")).toBe(
      photoOf("boss-suit-jacket"),
    );
    act(() => {
      tile(/Anzugsakko Huge/).blur();
    });
    expect(document.querySelector('[data-ware="ghost"]')).toBeNull();
  });

  it("hands the picture the occupied slot empty while a ghost shows over it, and the piece back after", async () => {
    letPictureRun();
    const user = userEvent.setup();
    await mountStep2();
    const blazer = slot("Kleiderstange, Abschnitt 3: Anzughose Huge");
    expect(handedSlot(2)?.productId).toBe("boss-suit-trousers");
    expect(vi.mocked(paintSketch)).toHaveBeenCalled();

    // A product of the collection dragged over it.
    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(tile(/Anzugsakko Huge/), { dataTransfer });
    fireEvent.dragOver(blazer, { dataTransfer });
    expect(ghostIn(blazer)).not.toBeNull();
    expect(handedSlot(2)).toBeNull();
    // The neighbours keep theirs.
    expect(handedSlot(1)).not.toBeNull();
    fireEvent.dragLeave(blazer, { dataTransfer });
    expect(ghostIn(blazer)).toBeNull();
    expect(handedSlot(2)?.productId).toBe("boss-suit-trousers");
    fireEvent.dragEnd(tile(/Anzugsakko Huge/), { dataTransfer });

    // A hovered product on the selected slot.
    await user.click(blazer);
    await user.hover(tile(/Anzugsakko Huge/));
    expect(ghostIn(blazer)).not.toBeNull();
    expect(handedSlot(2)).toBeNull();
    await user.unhover(tile(/Anzugsakko Huge/));
    expect(handedSlot(2)?.productId).toBe("boss-suit-trousers");
  });

  it("changes no project", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    await user.click(slot(EMPTY_SLOT));
    const before = step2.store.getState().project;
    await user.hover(tile(/Hemd Hank/));
    expect(step2.store.getState().project).toBe(before);
  });

  it("shows the ghost on the first free slot without a selected slot, and the hint says where a click goes", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.hover(tile(/Hemd Hank/));
    const target = slot(EMPTY_SLOT);
    expect(ghostIn(target)).not.toBeNull();
    expect(document.querySelectorAll('[data-ware="ghost"]')).toHaveLength(1);
    expect(
      inSidebar().getByText(
        "Ein Teil antippen: es kommt auf den nächsten freien Platz. Oder auf einen Platz in der Skizze ziehen.",
      ),
    ).toBeTruthy();
  });

  it("shows no ghost for the product the selected slot already holds", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.click(slot("Kleiderstange, Abschnitt 1: Veloursjacke Malbano"));
    await user.hover(tile(/Veloursjacke Malbano/));
    expect(document.querySelector('[data-ware="ghost"]')).toBeNull();
  });

  it("draws the ghost and the ring on the slot a dragged product is over, and ends with the drag", async () => {
    await mountStep2();
    const dataTransfer = createDataTransfer();
    const target = slot(EMPTY_SLOT);
    fireEvent.dragStart(tile(/Hemd Hank/), { dataTransfer });
    expect(ghostIn(target)).toBeNull();
    fireEvent.dragOver(target, { dataTransfer });
    expect(ghostIn(target)).not.toBeNull();
    expect(target.className).toContain("outline-4");
    fireEvent.dragLeave(target, { dataTransfer });
    expect(ghostIn(target)).toBeNull();
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.dragEnd(tile(/Hemd Hank/), { dataTransfer });
    expect(document.querySelector('[data-ware="ghost"]')).toBeNull();
  });

  it("keeps the drag's ghost when the browser sends mouse-out and blur to the tile after the drag started", async () => {
    await mountStep2();
    const dataTransfer = createDataTransfer();
    const target = slot(EMPTY_SLOT);
    fireEvent.dragStart(tile(/Hemd Hank/), { dataTransfer });
    fireEvent.mouseLeave(tile(/Hemd Hank/));
    fireEvent.blur(tile(/Hemd Hank/));
    fireEvent.dragOver(target, { dataTransfer });
    expect(ghostIn(target)).not.toBeNull();
    fireEvent.dragEnd(tile(/Hemd Hank/), { dataTransfer });
    // After the drag the tile reacts to the pointer again.
    fireEvent.mouseEnter(tile(/Hemd Hank/));
    fireEvent.mouseLeave(tile(/Hemd Hank/));
    expect(document.querySelector('[data-ware="ghost"]')).toBeNull();
  });
});
