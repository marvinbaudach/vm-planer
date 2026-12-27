import { createFixture, type Fixture } from "@vm-planner/wall";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountStep2, type Step2 } from "./step2-mount.tsx";

const REGION_PX = 500;

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-drag-vertical";
  URL.revokeObjectURL = () => undefined;
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = () => undefined;
});

afterEach(cleanup);

/** A pointer at (x, y) pixels of the region box; 50 px is 0.1 of it. */
const at = (x: number, y: number) => ({
  clientX: x,
  clientY: y,
  button: 0,
  buttons: 1,
  pointerId: 1,
});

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

const tagOf = (name: string, fixtureId?: string): HTMLElement => {
  const tags = document.querySelector<HTMLElement>("[data-tags]");
  if (tags === null) {
    throw new Error("no fixture tags");
  }
  const candidates = within(tags).getAllByRole("button", { name });
  const tag =
    fixtureId === undefined
      ? candidates[0]
      : tags.querySelector<HTMLElement>(
          `[data-fixture-tag="${fixtureId}"] button`,
        );
  if (tag === undefined || tag === null) {
    throw new Error(`no tag ${name}`);
  }
  return tag;
};

const fixture = (step2: Step2, id: string): Fixture => {
  const found = step2.store
    .getState()
    .project.fixtures.find((f) => f.id === id);
  if (found === undefined) {
    throw new Error(`no fixture ${id}`);
  }
  return found;
};

const topHandle = (id: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(
    `[data-fixture="${id}"] [data-handle="top"]`,
  );
  if (found === null) {
    throw new Error(`no top handle on ${id}`);
  }
  return found;
};

/**
 * A rail that stands on the line 0.77, which the photo's floor then is, a rail on the wall that
 * hangs above it, and a table on the floor line.
 */
const standing = (): Partial<Parameters<typeof mountStep2>[0]> => ({
  detected: [{ id: "rail", type: "rail", x: 0.1, width: 0.3, keep: true }],
  fixtures: [
    {
      ...createFixture({
        id: "rail",
        type: "rail",
        origin: "detected",
        x: 0.1,
        width: 0.3,
        y: 0.3,
        height: 0.47,
      }),
    },
    createFixture({
      id: "hanger",
      type: "rail",
      origin: "added",
      x: 0.6,
      width: 0.3,
      y: 0.4,
      height: 0.29,
    }),
    createFixture({
      id: "table",
      type: "table",
      origin: "added",
      x: 0.45,
      width: 0.1,
      y: 0.47,
      height: 0.3,
    }),
  ],
});

const RAIL_TAG = "Kleiderstange";
const HANGER_TAG = "Kleiderstange";
const TABLE_TAG = "Tisch";

describe("step 2: moving a fixture up and down by dragging", () => {
  it("moves both ways in one drag, which is one undo step", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    act(() => {
      step2.store.getState().startDraft("rail");
      step2.store.getState().placeDraft();
    });
    const id = step2.store.getState().project.fixtures[0]?.id ?? "";
    const before = fixture(step2, id);
    const steps = step2.store.getState().history.past.length;
    const box = region();

    fireEvent.pointerDown(tagOf("Kleiderstange"), at(100, 300));
    fireEvent.pointerMove(box, at(150, 200));
    fireEvent.pointerUp(box, at(150, 200));

    const after = fixture(step2, id);
    expect(after.x).toBeCloseTo(before.x + 0.1);
    // The rail stood on the bottom edge: 100 px up is 0.2 of the region's height.
    expect((after.y ?? 0) + (after.height ?? 0)).toBeCloseTo(0.8);
    expect(after.height).toBeCloseTo(0.47);
    expect(step2.store.getState().history.past).toHaveLength(steps + 1);
    act(() => {
      step2.store.getState().undo();
    });
    expect(fixture(step2, id)).toEqual(before);
  });

  it("holds the fixture's own line while the pointer is within 0.03 of it", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    act(() => {
      step2.store.getState().startDraft("rail");
      step2.store.getState().placeDraft();
    });
    const id = step2.store.getState().project.fixtures[0]?.id ?? "";
    const box = region();

    fireEvent.pointerDown(tagOf("Kleiderstange"), at(100, 300));
    // 10 px is 0.02: a slide along the wall that wobbles keeps the height to the pixel.
    fireEvent.pointerMove(box, at(200, 310));
    fireEvent.pointerUp(box, at(200, 310));

    expect(fixture(step2, id).x).toBeCloseTo(0.6);
    expect(fixture(step2, id)).not.toHaveProperty("y");
  });

  it("keeps the height to the pixel on a slide along the wall that wobbles", async () => {
    const step2 = await mountStep2(standing());
    const box = region();

    // The rail hangs at 0.4, away from the floor line: 10 px (0.02) of wobble moves nothing.
    fireEvent.pointerDown(tagOf(HANGER_TAG, "hanger"), at(400, 100));
    fireEvent.pointerMove(box, at(300, 110));
    fireEvent.pointerUp(box, at(300, 110));

    const table = fixture(step2, "hanger");
    expect(table.x).toBeCloseTo(0.4);
    expect(table.y).toBe(0.4);
    expect(table.height).toBe(0.29);
  });

  it("leaves its own line once the pointer is farther from it than 0.03", async () => {
    const step2 = await mountStep2(standing());
    const box = region();

    // 20 px up is 0.04: the rail's bottom (0.69) follows to 0.65, 0.12 from the floor line.
    fireEvent.pointerDown(tagOf(HANGER_TAG, "hanger"), at(400, 100));
    fireEvent.pointerMove(box, at(400, 80));
    fireEvent.pointerUp(box, at(400, 80));

    expect(fixture(step2, "hanger").y).toBeCloseTo(0.36);
  });

  it("writes no box to a fixture that has none when it only slides sideways", async () => {
    const step2 = await mountStep2();
    const box = region();

    fireEvent.pointerDown(tagOf(RAIL_TAG), at(100, 300));
    fireEvent.pointerMove(box, at(150, 305));
    fireEvent.pointerUp(box, at(150, 305));

    expect(fixture(step2, "det-rail").x).toBeCloseTo(0.3);
    expect(fixture(step2, "det-rail")).not.toHaveProperty("y");
    expect(fixture(step2, "det-rail")).not.toHaveProperty("height");
  });

  it("snaps the bottom edge to the line the photo's fixtures stand on", async () => {
    const step2 = await mountStep2(standing());
    const box = region();

    // The rail's bottom is at 0.69; 30 px (0.06) down is 0.75, within 0.03 of 0.77.
    fireEvent.pointerDown(tagOf(HANGER_TAG, "hanger"), at(400, 100));
    fireEvent.pointerMove(box, at(400, 130));
    fireEvent.pointerUp(box, at(400, 130));

    const table = fixture(step2, "hanger");
    expect((table.y ?? 0) + (table.height ?? 0)).toBeCloseTo(0.77);
    expect(table.x).toBeCloseTo(0.6);
  });

  it("does not snap farther from the line than 0.03", async () => {
    const step2 = await mountStep2(standing());
    const box = region();

    fireEvent.pointerDown(tagOf(HANGER_TAG, "hanger"), at(400, 100));
    fireEvent.pointerMove(box, at(400, 120));
    fireEvent.pointerUp(box, at(400, 120));

    const table = fixture(step2, "hanger");
    expect((table.y ?? 0) + (table.height ?? 0)).toBeCloseTo(0.73);
  });

  it("keeps the fixture inside the region", async () => {
    const step2 = await mountStep2(standing());
    const box = region();

    fireEvent.pointerDown(tagOf(HANGER_TAG, "hanger"), at(400, 100));
    fireEvent.pointerMove(box, at(400, 5000));
    fireEvent.pointerUp(box, at(400, 5000));

    const table = fixture(step2, "hanger");
    expect((table.y ?? 0) + (table.height ?? 0)).toBeCloseTo(1);
  });

  it("moves a table sideways only, whatever the pointer does vertically", async () => {
    const step2 = await mountStep2(standing());
    const box = region();
    const before = fixture(step2, "table");

    // 150 px up is 0.3 of the region's height; the table's x moves by 0.1.
    fireEvent.pointerDown(tagOf(TABLE_TAG), at(250, 300));
    fireEvent.pointerMove(box, at(300, 150));
    fireEvent.pointerUp(box, at(300, 150));

    const after = fixture(step2, "table");
    expect(after.x).toBeCloseTo(before.x + 0.1);
    expect(after.y).toBe(before.y);
    expect(after.height).toBe(before.height);
  });
});

describe("step 2: the top handle", () => {
  const select = async (name: string): Promise<void> => {
    await userEvent.setup().click(tagOf(name));
  };

  it("is on the selected fixture only, whatever its type", async () => {
    await mountStep2();
    expect(document.querySelectorAll('[data-handle="top"]')).toHaveLength(0);
    await select("Schaufensterpuppe");
    expect(document.querySelectorAll('[data-handle="top"]')).toHaveLength(1);
    expect(topHandle("added-mannequin").getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(topHandle("added-mannequin").className).toContain(
      "cursor-ns-resize",
    );
  });

  it("makes the fixture taller when dragged up, the bottom edge kept, in one step", async () => {
    const step2 = await mountStep2(standing());
    await select(RAIL_TAG);
    const box = region();
    const steps = step2.store.getState().history.past.length;

    // 50 px up is 0.1 of the region's height.
    fireEvent.pointerDown(topHandle("rail"), at(100, 150));
    fireEvent.pointerMove(box, at(100, 100));
    fireEvent.pointerUp(box, at(100, 100));

    const rail = fixture(step2, "rail");
    expect(rail.height).toBeCloseTo(0.57);
    expect((rail.y ?? 0) + (rail.height ?? 0)).toBeCloseTo(0.77);
    expect(step2.store.getState().history.past).toHaveLength(steps + 1);
  });

  it("makes it lower when dragged down, and no lower than the least height", async () => {
    const step2 = await mountStep2(standing());
    await select(RAIL_TAG);
    const box = region();

    fireEvent.pointerDown(topHandle("rail"), at(100, 150));
    fireEvent.pointerMove(box, at(100, 5000));
    fireEvent.pointerUp(box, at(100, 5000));

    const rail = fixture(step2, "rail");
    expect(rail.height).toBeCloseTo(0.05);
    expect((rail.y ?? 0) + (rail.height ?? 0)).toBeCloseTo(0.77);
  });

  it("reaches no higher than the region's top", async () => {
    const step2 = await mountStep2(standing());
    await select(RAIL_TAG);
    const box = region();

    fireEvent.pointerDown(topHandle("rail"), at(100, 150));
    fireEvent.pointerMove(box, at(100, -5000));
    fireEvent.pointerUp(box, at(100, -5000));

    const rail = fixture(step2, "rail");
    expect(rail.y).toBeCloseTo(0);
    expect(rail.height).toBeCloseTo(0.77);
  });

  it("follows the pointer for a fixture in front, which is drawn larger than it is stored", async () => {
    const step2 = await mountStep2();
    await select("Schaufensterpuppe");
    const box = region();
    const stored = fixture(step2, "added-mannequin");

    // The mannequin is in front and has no box: drawn 1.12 times as tall as its type's 0.47.
    fireEvent.pointerDown(topHandle("added-mannequin"), at(300, 150));
    fireEvent.pointerMove(box, at(300, 100));
    fireEvent.pointerUp(box, at(300, 100));

    expect(stored).not.toHaveProperty("height");
    const after = fixture(step2, "added-mannequin");
    expect(after.height).toBeCloseTo(0.47 + 0.1 / 1.12);
  });

  it("writes nothing when the handle is pressed and let go", async () => {
    const step2 = await mountStep2(standing());
    await select(RAIL_TAG);
    const before = step2.store.getState().project;
    const box = region();

    fireEvent.pointerDown(topHandle("rail"), at(100, 150));
    fireEvent.pointerUp(box, at(100, 150));

    expect(step2.store.getState().project).toBe(before);
  });
});

describe("step 2: what a fixture shows about being dragged", () => {
  it("has a tag with a title and the move cursor", async () => {
    await mountStep2();
    const tag = tagOf(RAIL_TAG);
    expect(tag.getAttribute("title")).toBe(
      "Ziehen, um das Möbel zu verschieben",
    );
    expect(tag.className).toContain("cursor-move");
  });

  it("shows the move cursor on the body and the resize cursors on the handles", async () => {
    await mountStep2();
    await userEvent.setup().click(tagOf(RAIL_TAG));
    const body = document.querySelector<HTMLElement>(
      '[data-fixture="det-rail"]',
    );
    expect(body?.className).toContain("cursor-move");
    expect(
      document.querySelector('[data-fixture="det-rail"] [data-handle="left"]')
        ?.className,
    ).toContain("cursor-ew-resize");
    expect(topHandle("det-rail").className).toContain("cursor-ns-resize");
  });
});
