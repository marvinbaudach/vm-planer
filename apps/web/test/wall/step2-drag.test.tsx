import type { Fixture } from "@vm-planner/wall";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planSketch } from "../../src/wall/step3/sketch-layout.ts";
import { paintSketch } from "../../src/wall/step3/sketch-paint.ts";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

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

const REGION_PX = 500;

const capture = vi.fn();

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-drag";
  URL.revokeObjectURL = () => undefined;
  Element.prototype.setPointerCapture = capture;
  Element.prototype.releasePointerCapture = () => undefined;
  capture.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RAIL_TAG = "Kleiderstange";

const at = (x: number, y = 100) => ({
  clientX: x,
  clientY: y,
  button: 0,
  buttons: 1,
  pointerId: 1,
});

/** The region box, 500 px wide, so 50 px is 0.1 of the region. */
const region = (): HTMLElement => {
  const box = screen.getByTestId("region");
  box.getBoundingClientRect = () => ({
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
  return box;
};

const tag = (): HTMLElement => inMain().getByRole("button", { name: RAIL_TAG });

const wrapper = (id: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(`[data-fixture="${id}"]`);
  if (found === null) {
    throw new Error(`no fixture ${id}`);
  }
  return found;
};

const handle = (id: string, side: "left" | "right"): HTMLElement => {
  const found = wrapper(id).querySelector<HTMLElement>(
    `[data-handle="${side}"]`,
  );
  if (found === null) {
    throw new Error(`no ${side} handle on ${id}`);
  }
  return found;
};

const rail = (step2: Step2): Fixture => {
  const found = step2.store
    .getState()
    .project.fixtures.find(({ id }) => id === "det-rail");
  if (found === undefined) {
    throw new Error("no rail");
  }
  return found;
};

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

const leftPercent = (element: HTMLElement): number =>
  Number.parseFloat(element.style.left);

describe("step 2: moving a fixture by dragging", () => {
  it("hands the picture the preview, not the stored fixture, before the pointer is up", async () => {
    vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("none")));
    vi.stubGlobal("fetch", () => Promise.reject(new Error("none")));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => ({
        setTransform: vi.fn(),
        clearRect: vi.fn(),
      })) as unknown as typeof HTMLCanvasElement.prototype.getContext,
    );
    const step2 = await mountStep2();
    const stored = rail(step2).x;
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, at(125));
    fireEvent.pointerMove(box, at(150));
    const painted = vi.mocked(paintSketch).mock.calls.length;
    const handed = vi
      .mocked(planSketch)
      .mock.calls.at(-1)?.[0]
      .fixtures.find(({ id }) => id === "det-rail");
    // Mid-drag: the picture is planned from the preview and the store is untouched.
    expect(handed?.x).toBeCloseTo(0.3);
    expect(rail(step2).x).toBe(stored);
    expect(painted).toBeGreaterThan(0);
    fireEvent.pointerUp(box, at(150));
    const after = vi
      .mocked(planSketch)
      .mock.calls.at(-1)?.[0]
      .fixtures.find(({ id }) => id === "det-rail");
    expect(after?.x).toBeCloseTo(rail(step2).x);
  });

  it("moves the fixture by the dragged distance and writes the store once, on release", async () => {
    const step2 = await mountStep2();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, at(125));
    fireEvent.pointerMove(box, at(150));
    // Mid-drag the fixture is drawn at the preview and the store is untouched.
    expect(leftPercent(wrapper("det-rail"))).toBeCloseTo(30);
    expect(writes.count()).toBe(0);
    fireEvent.pointerUp(box, at(150));

    expect(writes.count()).toBe(1);
    expect(rail(step2).x).toBeCloseTo(0.3);
    expect(leftPercent(wrapper("det-rail"))).toBeCloseTo(30);
  });

  it("does not select when the browser sends a click after the drag, and selects on the next click", async () => {
    const step2 = await mountStep2();
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, at(150));
    fireEvent.pointerUp(box, at(150));
    fireEvent.click(tag());
    expect(step2.store.getState().selection).toBeNull();

    await userEvent.setup().click(tag());
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: null,
    });
  });

  it("moves the fixture when the body outside its slots is dragged", async () => {
    const step2 = await mountStep2();
    const box = region();

    fireEvent.pointerDown(wrapper("det-rail"), at(100));
    fireEvent.pointerMove(box, at(75));
    fireEvent.pointerUp(box, at(75));

    expect(rail(step2).x).toBeCloseTo(0.15);
  });

  it("only selects on a press without a move", async () => {
    const step2 = await mountStep2();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, at(103));
    fireEvent.pointerUp(tag(), at(103));
    fireEvent.click(tag());

    expect(writes.count()).toBe(0);
    expect(rail(step2).x).toBe(0.2);
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: null,
    });
  });

  it("does not drag from a slot", async () => {
    const step2 = await mountStep2();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 4: leer",
      }),
      at(100),
    );
    fireEvent.pointerMove(box, at(200));
    fireEvent.pointerUp(box, at(200));

    expect(writes.count()).toBe(0);
  });

  it("keeps the fixture inside the region", async () => {
    const step2 = await mountStep2();
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, at(5000));
    fireEvent.pointerUp(box, at(5000));

    expect(rail(step2).x).toBeCloseTo(0.7);
  });

  it("stops a drag whose button was released where nothing heard it", async () => {
    const step2 = await mountStep2();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, { ...at(300), buttons: 0 });
    fireEvent.pointerMove(box, at(350));
    fireEvent.pointerUp(box, at(350));

    expect(writes.count()).toBe(0);
  });
});

describe("step 2: a drag that ends in an odd way", () => {
  it("commits the last preview when the pointer is released before React has rendered it", async () => {
    const step2 = await mountStep2();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    // One act around both events: no render happens between the move and the release.
    act(() => {
      fireEvent.pointerMove(box, at(150));
      fireEvent.pointerUp(box, at(150));
    });

    expect(writes.count()).toBe(1);
    expect(rail(step2).x).toBeCloseTo(0.3);
  });

  it("commits a flick whose move and release arrive in one render", async () => {
    const step2 = await mountStep2();
    const box = region();

    act(() => {
      fireEvent.pointerDown(tag(), at(100));
      fireEvent.pointerMove(box, at(150));
      fireEvent.pointerUp(box, at(150));
    });

    expect(rail(step2).x).toBeCloseTo(0.3);
    // The click that follows the flick does not select.
    fireEvent.click(tag());
    expect(step2.store.getState().selection).toBeNull();
  });

  it("ends the drag on pointercancel without writing the store", async () => {
    const step2 = await mountStep2();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, at(150));
    expect(leftPercent(wrapper("det-rail"))).toBeCloseTo(30);
    fireEvent.pointerCancel(box, at(150));
    expect(leftPercent(wrapper("det-rail"))).toBeCloseTo(20);
    fireEvent.pointerMove(box, at(250));
    fireEvent.pointerUp(box, at(250));

    expect(writes.count()).toBe(0);
    expect(rail(step2).x).toBe(0.2);
  });

  it("writes nothing for a fixture that was removed during the drag", async () => {
    const step2 = await mountStep2();
    const box = region();

    const startLeft = leftPercent(wrapper("added-mannequin"));
    fireEvent.pointerDown(wrapper("added-mannequin"), at(100));
    fireEvent.pointerMove(box, at(150));
    expect(leftPercent(wrapper("added-mannequin"))).not.toBeCloseTo(startLeft);
    act(() => {
      step2.store.getState().removeFixture("added-mannequin");
    });
    const writes = countWrites(step2);
    fireEvent.pointerMove(box, at(200));
    fireEvent.pointerUp(box, at(200));

    expect(writes.count()).toBe(0);
    expect(
      document.querySelector('[data-fixture="added-mannequin"]'),
    ).toBeNull();
    expect(step2.store.getState().project.fixtures.map(({ id }) => id)).toEqual(
      ["det-cabinet", "det-rail", "det-shelf", "added-table"],
    );
  });

  it("neither throws nor writes when the screen goes away during the drag", async () => {
    const step2 = await mountStep2();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    fireEvent.pointerMove(box, at(150));
    cleanup();

    expect(() => {
      fireEvent.pointerMove(box, at(200));
      fireEvent.pointerUp(box, at(200));
    }).not.toThrow();
    expect(writes.count()).toBe(0);
    expect(rail(step2).x).toBe(0.2);
  });
});

describe("step 2: when the pointer is captured", () => {
  it("captures a move drag only once it passes 4 px", async () => {
    await mountStep2();
    const box = region();

    fireEvent.pointerDown(tag(), at(100));
    expect(capture).not.toHaveBeenCalled();
    fireEvent.pointerMove(box, at(103));
    expect(capture).not.toHaveBeenCalled();
    fireEvent.pointerMove(box, at(105));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.contexts[0]).toBe(box);
    fireEvent.pointerMove(box, at(120));
    expect(capture).toHaveBeenCalledTimes(1);
  });

  it("captures a width drag on pointer down", async () => {
    await mountStep2();
    await userEvent.setup().click(tag());
    capture.mockClear();

    const box = region();
    fireEvent.pointerDown(handle("det-rail", "right"), at(400));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.contexts[0]).toBe(box);
    fireEvent.pointerMove(box, at(425));
    expect(capture).toHaveBeenCalledTimes(1);
  });
});

/** The width handles; the top handle (`data-handle="top"`) is the height's and has its own tests. */
const WIDTH_HANDLES = '[data-handle="left"], [data-handle="right"]';

describe("step 2: the width handles", () => {
  const selectRail = async (): Promise<Step2> => {
    const step2 = await mountStep2();
    await userEvent.setup().click(tag());
    return step2;
  };

  it("show on the selected fixture when its type has more than one column count", async () => {
    await mountStep2();
    expect(document.querySelectorAll("[data-handle]")).toHaveLength(0);

    await userEvent.setup().click(tag());
    expect(wrapper("det-rail").querySelectorAll(WIDTH_HANDLES)).toHaveLength(2);
    expect(handle("det-rail", "left").getAttribute("aria-hidden")).toBe("true");

    await userEvent
      .setup()
      .click(inMain().getByRole("button", { name: "Schaufensterpuppe" }));
    // A mannequin has one column count, the rail is no longer selected.
    expect(document.querySelectorAll(WIDTH_HANDLES)).toHaveLength(0);
  });

  it("show on no cabinet", async () => {
    await mountStep2();
    await userEvent
      .setup()
      .click(inMain().getByRole("button", { name: /^Schrank/ }));
    expect(document.querySelectorAll(WIDTH_HANDLES)).toHaveLength(0);
  });

  it("turn a rail of 4 columns into 6 when the right handle is dragged outwards, left edge in place", async () => {
    const step2 = await selectRail();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(handle("det-rail", "right"), at(400));
    fireEvent.pointerMove(box, at(475));
    // The preview already shows six slots.
    expect(
      wrapper("det-rail").querySelectorAll("button[data-slot]"),
    ).toHaveLength(6);
    expect(writes.count()).toBe(0);
    fireEvent.pointerUp(box, at(475));

    const after = rail(step2);
    expect(writes.count()).toBe(1);
    expect(after.columns).toBe(6);
    expect(after.x).toBeCloseTo(0.2);
    expect(after.width).toBeCloseTo(0.45);
    // The blazer stays in its column.
    expect(after.slots[2]?.productId).toBe("boss-suit-trousers");
  });

  it("keep the right edge when the left handle is dragged outwards", async () => {
    const step2 = await selectRail();
    const box = region();

    fireEvent.pointerDown(handle("det-rail", "left"), at(100));
    fireEvent.pointerMove(box, at(25));
    fireEvent.pointerUp(box, at(25));

    const after = rail(step2);
    expect(after.columns).toBe(6);
    expect(after.x).toBeCloseTo(0.05);
    expect(after.x + after.width).toBeCloseTo(0.5);
  });

  it("narrow the fixture when a handle is dragged inwards", async () => {
    const step2 = await selectRail();
    const box = region();

    fireEvent.pointerDown(handle("det-rail", "right"), at(400));
    fireEvent.pointerMove(box, at(325));
    fireEvent.pointerUp(box, at(325));

    expect(rail(step2).columns).toBe(2);
    expect(rail(step2).x).toBeCloseTo(0.2);
  });

  it("write nothing when the drag ends on the same column count", async () => {
    const step2 = await selectRail();
    const writes = countWrites(step2);
    const box = region();

    fireEvent.pointerDown(handle("det-rail", "right"), at(400));
    fireEvent.pointerMove(box, at(410));
    fireEvent.pointerUp(box, at(410));

    expect(writes.count()).toBe(0);
    expect(rail(step2).columns).toBe(4);
  });

  it("do not move the fixture while a handle is dragged", async () => {
    const step2 = await selectRail();
    const box = region();

    fireEvent.pointerDown(handle("det-rail", "right"), at(400));
    fireEvent.pointerMove(box, at(410));
    fireEvent.pointerUp(box, at(410));

    expect(rail(step2).x).toBe(0.2);
  });

  it("let neither a selection nor a native drag start on the sketch", async () => {
    await selectRail();
    expect(region().classList.contains("select-none")).toBe(true);
    // fireEvent returns false when the event was cancelled.
    expect(fireEvent.dragStart(handle("det-rail", "right"))).toBe(false);
    expect(fireEvent.dragStart(tag())).toBe(false);
  });
});
