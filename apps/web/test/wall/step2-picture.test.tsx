import { EXAMPLE_PROJECT, type Fixture, type SlotRef } from "@vm-planner/wall";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import type { Held } from "../../src/wall/step2/held.ts";
import { SketchPicture } from "../../src/wall/step2/SketchPicture.tsx";
import { planSketch } from "../../src/wall/step3/sketch-layout.ts";
import { paintSketch } from "../../src/wall/step3/sketch-paint.ts";
import { COLLECTION } from "./test-collection.ts";

// What the picture holds and paints is tested elsewhere; these tests only see that it is painted.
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

const REGION = { x: 0.1, y: 0.2, width: 0.6, height: 0.5 };
const PHOTO = { width: 1600, height: 1000 };
const FIXTURES = EXAMPLE_PROJECT.fixtures;

const painted = (): number => vi.mocked(paintSketch).mock.calls.length;

type Stubs = {
  readonly createImageBitmap: Mock;
  readonly closed: Mock;
};

function stubBrowser(): Stubs {
  const closed = vi.fn();
  const createImageBitmap = vi.fn(() =>
    Promise.resolve({ width: 10, height: 10, close: closed }),
  );
  vi.stubGlobal("createImageBitmap", createImageBitmap);
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve({
        ok: true,
        blob: () => Promise.resolve(new Blob(["x"])),
      }),
    ),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    (() => ({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  );
  return { createImageBitmap, closed };
}

/** The first placed piece of the example. */
function firstGarment(): {
  readonly fixture: Fixture;
  readonly index: number;
  readonly placement: NonNullable<Fixture["slots"][number]>;
} {
  for (const fixture of FIXTURES) {
    const index = fixture.slots.findIndex((slot) => slot !== null);
    const placement = fixture.slots[index];
    if (placement !== undefined && placement !== null) {
      return { fixture, index, placement };
    }
  }
  throw new Error("no garment in the example");
}

const picture = (
  fixtures: readonly Fixture[] = FIXTURES,
  products = COLLECTION,
  held: Held | null = null,
  over: SlotRef | null = null,
  reached: string | null = null,
) => (
  <SketchPicture
    region={REGION}
    photo={PHOTO}
    fixtures={fixtures}
    products={products}
    selection={null}
    held={held}
    over={over}
    reached={reached}
  />
);

beforeEach(() => {
  vi.mocked(paintSketch).mockClear();
  vi.mocked(planSketch).mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("step 2: the picture under the sketch", () => {
  it("paints on mount, onto a canvas that is hidden and takes no pointer", () => {
    stubBrowser();
    const { container } = render(picture());
    expect(painted()).toBeGreaterThan(0);
    const canvas = container.querySelector("canvas");
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
    expect(canvas?.className).toContain("pointer-events-none");
  });

  it("paints again when a fixture changes, and when the products change", () => {
    stubBrowser();
    const { rerender } = render(picture());
    const first = painted();
    rerender(
      picture(
        FIXTURES.map((fixture, index) =>
          index === 0 ? { ...fixture, x: fixture.x + 0.01 } : fixture,
        ),
      ),
    );
    const second = painted();
    expect(second).toBeGreaterThan(first);
    rerender(
      picture(
        FIXTURES,
        COLLECTION.map((product) => ({ ...product })),
      ),
    );
    expect(painted()).toBeGreaterThan(second);
  });

  it("does not paint again for the same inputs", () => {
    stubBrowser();
    const { rerender } = render(picture());
    const first = painted();
    rerender(picture());
    expect(painted()).toBe(first);
  });

  it("paints again when a product photo has loaded, and loads each photo once", async () => {
    const stubs = stubBrowser();
    const { rerender } = render(picture());
    const before = painted();
    await waitFor(() => {
      expect(painted()).toBeGreaterThan(before);
    });
    const loads = stubs.createImageBitmap.mock.calls.length;
    expect(loads).toBeGreaterThan(0);
    rerender(
      picture(
        FIXTURES.map((fixture, index) =>
          index === 0 ? { ...fixture, x: fixture.x + 0.01 } : fixture,
        ),
      ),
    );
    expect(stubs.createImageBitmap).toHaveBeenCalledTimes(loads);
  });

  it("closes the loaded photos on unmount", async () => {
    const stubs = stubBrowser();
    const { unmount } = render(picture());
    await waitFor(() => {
      expect(stubs.createImageBitmap).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(painted()).toBeGreaterThan(1);
    });
    unmount();
    expect(stubs.closed).toHaveBeenCalled();
  });

  it("leaves the garment being carried out of what it hands to planSketch", () => {
    stubBrowser();
    const fixture = FIXTURES.find(({ slots }) => slots.some((s) => s !== null));
    const index = fixture?.slots.findIndex((slot) => slot !== null) ?? -1;
    const placement = fixture?.slots[index];
    if (
      fixture === undefined ||
      placement === null ||
      placement === undefined
    ) {
      throw new Error("no garment in the example");
    }
    render(
      picture(FIXTURES, COLLECTION, {
        productId: placement.productId,
        by: "drag",
        from: { fixtureId: fixture.id, slotIndex: index, placement },
      }),
    );
    const handed = vi.mocked(planSketch).mock.calls.at(-1)?.[0].fixtures;
    expect(
      handed?.find(({ id }) => id === fixture.id)?.slots[index],
    ).toBeNull();
    // The project itself keeps it.
    expect(fixture.slots[index]).toBe(placement);
  });

  it("leaves out the piece of the occupied slot a product is dragged over, which shows the ghost", () => {
    stubBrowser();
    const { fixture, index, placement } = firstGarment();
    const other = COLLECTION.find(({ id }) => id !== placement.productId);
    if (other === undefined) {
      throw new Error("no second product");
    }
    const over = { fixtureId: fixture.id, slotIndex: index };
    const handed = (): readonly Fixture[] | undefined =>
      vi.mocked(planSketch).mock.calls.at(-1)?.[0].fixtures;
    const slotOf = (fixtures: readonly Fixture[] | undefined) =>
      fixtures?.find(({ id }) => id === fixture.id)?.slots[index];

    const { rerender } = render(picture());
    expect(slotOf(handed())).toBe(placement);
    // Held but not over a slot: nothing is left out.
    rerender(
      picture(FIXTURES, COLLECTION, { productId: other.id, by: "drag" }, null),
    );
    expect(slotOf(handed())).toBe(placement);
    // Over the slot: the ghost replaces the piece.
    rerender(
      picture(FIXTURES, COLLECTION, { productId: other.id, by: "drag" }, over),
    );
    expect(slotOf(handed())).toBeNull();
    // Dropped or left: the piece is back.
    rerender(picture());
    expect(slotOf(handed())).toBe(placement);
  });

  it("keeps the piece when the dragged product would change nothing over its slot", () => {
    stubBrowser();
    const { fixture, index, placement } = firstGarment();
    render(
      picture(
        FIXTURES,
        COLLECTION,
        { productId: placement.productId, by: "hover" },
        { fixtureId: fixture.id, slotIndex: index },
      ),
    );
    const handed = vi.mocked(planSketch).mock.calls.at(-1)?.[0].fixtures;
    expect(handed?.find(({ id }) => id === fixture.id)?.slots[index]).toBe(
      placement,
    );
  });

  it("does not paint again for fixtures that are new arrays with the same content", () => {
    stubBrowser();
    const { rerender } = render(picture());
    const first = painted();
    rerender(picture(FIXTURES.map((fixture) => ({ ...fixture }))));
    expect(painted()).toBe(first);
  });

  it("sets the canvas size once and only clears it for a repaint of the same size", () => {
    stubBrowser();
    const sizes: number[] = [];
    const proto = HTMLCanvasElement.prototype;
    const width = Object.getOwnPropertyDescriptor(proto, "width");
    let current = 0;
    Object.defineProperty(proto, "width", {
      configurable: true,
      get: () => current,
      set: (value: number) => {
        sizes.push(value);
        current = value;
      },
    });
    try {
      const { rerender } = render(picture());
      const first = sizes.length;
      expect(first).toBe(1);
      rerender(
        picture(
          FIXTURES.map((fixture, index) =>
            index === 0 ? { ...fixture, x: fixture.x + 0.01 } : fixture,
          ),
        ),
      );
      expect(sizes.length).toBe(first);
    } finally {
      if (width === undefined) {
        Reflect.deleteProperty(proto, "width");
      } else {
        Object.defineProperty(proto, "width", width);
      }
    }
  });

  it("is silent without createImageBitmap", () => {
    stubBrowser();
    vi.stubGlobal("createImageBitmap", undefined);
    expect(() => render(picture())).not.toThrow();
    expect(painted()).toBe(0);
  });

  it("is silent without a 2D context", () => {
    stubBrowser();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(() => render(picture())).not.toThrow();
    expect(painted()).toBe(0);
  });

  it("paints the reached fixture alone on a canvas of its own and the rest on the main one", () => {
    stubBrowser();
    const contexts = new Map<HTMLCanvasElement, { clearRect: Mock }>();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      function (this: HTMLCanvasElement) {
        const known = contexts.get(this) ?? { clearRect: vi.fn() };
        contexts.set(this, known);
        return { setTransform: vi.fn(), ...known };
      } as unknown as typeof HTMLCanvasElement.prototype.getContext,
    );
    const front = FIXTURES[1];
    if (front === undefined) {
      throw new Error("no second fixture in the example");
    }
    const { container, rerender } = render(picture());
    const main = container.querySelector<HTMLCanvasElement>(
      '[data-testid="sketch-picture"]',
    );
    const second = container.querySelector<HTMLCanvasElement>(
      '[data-testid="sketch-picture-reached"]',
    );
    if (main === null || second === null) {
      throw new Error("a canvas is missing");
    }
    expect(second.getAttribute("aria-hidden")).toBe("true");
    expect(second.className).toContain("pointer-events-none");
    // Nothing reached: one paint, the second canvas is not touched, the main one is not faded.
    expect(vi.mocked(planSketch)).toHaveBeenCalledTimes(1);
    expect(contexts.has(second)).toBe(false);
    expect(main.hasAttribute("data-faded")).toBe(false);
    expect(main.className).not.toContain("opacity-45");
    expect(main.className).not.toContain("transition-opacity");

    vi.mocked(planSketch).mockClear();
    vi.mocked(paintSketch).mockClear();
    rerender(picture(FIXTURES, COLLECTION, null, null, front.id));
    const handed = vi
      .mocked(planSketch)
      .mock.calls.map(([input]) => input.fixtures.map(({ id }) => id));
    expect(handed).toEqual([
      FIXTURES.filter(({ id }) => id !== front.id).map(({ id }) => id),
      [front.id],
    ]);
    expect(vi.mocked(paintSketch).mock.calls.map(([ctx]) => ctx)).toEqual([
      expect.objectContaining({ clearRect: contexts.get(main)?.clearRect }),
      expect.objectContaining({ clearRect: contexts.get(second)?.clearRect }),
    ]);
    expect(main.hasAttribute("data-faded")).toBe(true);
    expect(main.className).toContain("opacity-45");
    expect(main.className).toContain("transition-opacity");

    // The reach ends: the second canvas is cleared, the main one has the whole list again.
    const cleared = contexts.get(second)?.clearRect;
    cleared?.mockClear();
    vi.mocked(planSketch).mockClear();
    rerender(picture());
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(planSketch).mock.calls.map(([input]) => input.fixtures.length),
    ).toEqual([FIXTURES.length]);
    expect(main.hasAttribute("data-faded")).toBe(false);
    expect(main.className).not.toContain("transition-opacity");
    // Cleared once only.
    rerender(picture(FIXTURES.map((fixture) => ({ ...fixture }))));
    expect(cleared).toHaveBeenCalledTimes(1);
  });
});
