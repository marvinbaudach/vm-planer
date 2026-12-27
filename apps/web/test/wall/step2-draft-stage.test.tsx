import { boxOf, createFixture, type Fixture } from "@vm-planner/wall";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planSketch } from "../../src/wall/step3/sketch-layout.ts";
import { paintSketch } from "../../src/wall/step3/sketch-paint.ts";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

// What the picture holds and paints is another test's business; here only what it is handed counts.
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

const REGION_PX = 500;

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-draft-stage";
  URL.revokeObjectURL = () => undefined;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const table = (): Fixture =>
  createFixture({
    id: "table-1",
    type: "table",
    origin: "added",
    x: 0.5,
    width: 0.3,
  });

/** A step 2 with one table and an open draft of a rail. */
async function openDraft(): Promise<Step2> {
  const step2 = await mountStep2({ fixtures: [table()] });
  act(() => {
    step2.store.getState().startDraft("rail");
  });
  return step2;
}

/** The layer over the region box, 500 px wide and high, so 50 px is 0.1 of the region. */
const layer = (): HTMLElement => {
  const found = screen.getByTestId("draft-layer");
  found.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: REGION_PX,
    bottom: REGION_PX,
    width: REGION_PX,
    height: REGION_PX,
    toJSON: () => ({}),
  });
  return found;
};

const at = (x: number, y: number): { clientX: number; clientY: number } => ({
  clientX: x * REGION_PX,
  clientY: y * REGION_PX,
});

const frameLeft = (): number =>
  Number.parseFloat(screen.getByTestId("draft-frame").style.left);

describe("the ghost on the stage", () => {
  it("is framed and tagged over the region, and the sketch under it is inert", async () => {
    await openDraft();
    expect(screen.getByTestId("draft-tag").textContent).toBe(
      "Neu: Kleiderstange",
    );
    expect(screen.getByTestId("region").hasAttribute("inert")).toBe(true);
  });

  it("is painted by the canvas but not listed by the sketch's DOM", async () => {
    vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("none")));
    vi.stubGlobal("fetch", () => Promise.reject(new Error("none")));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => ({
        setTransform: vi.fn(),
        clearRect: vi.fn(),
      })) as unknown as typeof HTMLCanvasElement.prototype.getContext,
    );
    await openDraft();
    const plans = vi.mocked(planSketch).mock.calls;
    const last = plans[plans.length - 1]?.[0];
    expect(last?.fixtures.map(({ id }) => id)).toEqual(["table-1", "ghost"]);
    expect(vi.mocked(paintSketch)).toHaveBeenCalled();
    expect(document.querySelector('[data-fixture="ghost"]')).toBeNull();
    expect(
      inMain().queryByRole("button", { name: /Kleiderstange/ }),
    ).toBeNull();
  });

  it("is not there without a draft, and the sketch reacts", async () => {
    const step2 = await openDraft();
    act(() => {
      step2.store.getState().cancelDraft();
    });
    expect(screen.queryByTestId("draft-layer")).toBeNull();
    expect(screen.getByTestId("region").hasAttribute("inert")).toBe(false);
  });

  it("follows the pointer and returns to its start place when the pointer leaves", async () => {
    await openDraft();
    const box = layer();
    const start = frameLeft();
    fireEvent.pointerMove(box, at(0.9, 0.9));
    expect(frameLeft()).toBeGreaterThan(start);
    fireEvent.pointerLeave(box);
    expect(frameLeft()).toBeCloseTo(start);
  });

  it("places the ghost where it is shown on a click, selects it and closes the draft", async () => {
    const step2 = await openDraft();
    const box = layer();
    fireEvent.pointerMove(box, at(0.2, 1));
    fireEvent.click(box, at(0.2, 1));
    const { project, selection, draft } = step2.store.getState();
    const placed = project.fixtures[1];
    expect(placed?.type).toBe("rail");
    expect((placed?.x ?? 0) + (placed?.width ?? 0) / 2).toBeCloseTo(0.2);
    expect(selection).toEqual({ fixtureId: placed?.id, slotIndex: 0 });
    expect(draft).toBeNull();
    expect(screen.queryByTestId("draft-layer")).toBeNull();
  });

  it("starts the next draft at its start place, not where the last one was placed", async () => {
    const step2 = await openDraft();
    const box = layer();
    fireEvent.pointerMove(box, at(0.2, 1));
    fireEvent.click(box, at(0.2, 1));
    expect(screen.queryByTestId("draft-layer")).toBeNull();
    act(() => {
      step2.store.getState().startDraft("mannequin");
    });
    // The rail stands at 0.06 to 0.34 and the table at 0.5 to 0.8: the first gap that takes the
    // mannequin starts at 0.34. The pointer was at 0.2, over the rail, which would be taken.
    expect(screen.getByTestId("draft-tag").textContent).toBe(
      "Neu: Schaufensterpuppe",
    );
    expect(screen.getByTestId("draft-frame").hasAttribute("data-taken")).toBe(
      false,
    );
    expect(
      Number.parseFloat(screen.getByTestId("draft-frame").style.left),
    ).toBeCloseTo(34);
  });

  it("reaches the floor line with a fixture in front: the pointer may go below the region by the drop", async () => {
    const step2 = await openDraft();
    act(() => {
      step2.store.getState().changeDraft({ depth: "front" });
    });
    expect(screen.getByTestId("draft-strip")).toBeTruthy();
    const box = layer();
    fireEvent.pointerMove(box, at(0.2, 1.09));
    fireEvent.click(box, at(0.2, 1.09));
    const placed = step2.store.getState().project.fixtures[1];
    expect(placed?.depth).toBe("front");
    expect(
      placed === undefined ? 0 : boxOf(placed).y + boxOf(placed).height,
    ).toBeCloseTo(1);
  });

  it("has no strip below the region for a fixture on the wall", async () => {
    await openDraft();
    expect(screen.queryByTestId("draft-strip")).toBeNull();
  });

  it("places where a tap hit even when no pointer move came before", async () => {
    const step2 = await openDraft();
    fireEvent.click(layer(), at(0.2, 1));
    const placed = step2.store.getState().project.fixtures[1];
    expect((placed?.x ?? 0) + (placed?.width ?? 0) / 2).toBeCloseTo(0.2);
  });

  it("places a tap on a free spot although the ghost was last shown on a taken one", async () => {
    const step2 = await openDraft();
    const box = layer();
    fireEvent.pointerMove(box, at(0.65, 1));
    expect(screen.getByTestId("draft-tag").textContent).toBe("Stelle belegt");
    // A touch tap sends no pointer move: the ghost still stands on the table.
    fireEvent.click(box, at(0.2, 1));
    const placed = step2.store.getState().project.fixtures[1];
    expect(placed?.type).toBe("rail");
    expect((placed?.x ?? 0) + (placed?.width ?? 0) / 2).toBeCloseTo(0.2);
    expect(step2.store.getState().draft).toBeNull();
  });

  it("turns to «Stelle belegt» over a fixture of the same depth and places nothing", async () => {
    const step2 = await openDraft();
    const box = layer();
    fireEvent.pointerMove(box, at(0.65, 1));
    expect(screen.getByTestId("draft-tag").textContent).toBe("Stelle belegt");
    expect(screen.getByTestId("draft-frame").hasAttribute("data-taken")).toBe(
      true,
    );
    fireEvent.click(box, at(0.65, 1));
    expect(step2.store.getState().project.fixtures).toHaveLength(1);
    expect(step2.store.getState().draft).not.toBeNull();
    fireEvent.pointerMove(box, at(0.2, 1));
    expect(screen.getByTestId("draft-tag").textContent).toBe(
      "Neu: Kleiderstange",
    );
  });
});

describe("Escape and the bar with a draft", () => {
  it("closes the draft first, and a second press deselects as before", async () => {
    const step2 = await openDraft();
    await userEvent.setup().keyboard("{Escape}");
    expect(step2.store.getState().draft).toBeNull();
    act(() => {
      step2.store.getState().select({ fixtureId: "table-1", slotIndex: null });
    });
    await userEvent.setup().keyboard("{Escape}");
    expect(step2.store.getState().selection).toBeNull();
  });

  it("keeps the focus on the main area when Escape closes the draft from inside its panel", async () => {
    const step2 = await openDraft();
    const control = screen.getByRole("button", { name: "Davor im Raum" });
    control.focus();
    expect(document.activeElement).toBe(control);
    await userEvent.setup().keyboard("{Escape}");
    expect(step2.store.getState().draft).toBeNull();
    expect(control.isConnected).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("says where to click while a draft is open", async () => {
    const step2 = await openDraft();
    const hint =
      "Neues Möbel: in die Skizze klicken, wo es stehen soll. Esc bricht ab.";
    expect(inMain().getByText(hint)).toBeTruthy();
    act(() => {
      step2.store.getState().cancelDraft();
    });
    expect(inMain().queryByText(hint)).toBeNull();
  });
});
