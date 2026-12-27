import {
  createFixture,
  type Fixture,
  type Placement,
  type Project,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it } from "vitest";
import {
  createWallStore,
  resolveSelection,
  type WallState,
} from "../../src/wall/store.ts";
import { createWorld, persist, putGatedProject, type World } from "./world.ts";

const detectedRail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.2,
    width: 0.3,
  });

const addedTable = (): Fixture =>
  createFixture({
    id: "table-1",
    type: "table",
    origin: "added",
    x: 0.6,
    width: 0.3,
  });

type Setup = {
  readonly world: World;
  readonly store: StoreApi<WallState>;
};

/** A store on step 2: a detected rail (kept) and an added table, both empty. */
async function openStep2(overrides: Partial<Project> = {}): Promise<Setup> {
  const world = createWorld();
  const project = await putGatedProject(world.images, {
    detected: [
      { id: "det-rail", type: "rail", x: 0.2, width: 0.3, keep: true },
    ],
    fixtures: [detectedRail(), addedTable()],
    ...overrides,
  });
  persist(world, { step: 2, project });
  return { world, store: world.newStore() };
}

const fixtureOf = (store: StoreApi<WallState>, id: string): Fixture => {
  const found = store.getState().project.fixtures.find((f) => f.id === id);
  if (found === undefined) {
    throw new Error(`no fixture ${id}`);
  }
  return found;
};

describe("step 2 store: select", () => {
  it("stores the selection and clears it again", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 1 });
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 1,
    });
    store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: null,
    });
    store.getState().select(null);
    expect(store.getState().selection).toBeNull();
  });

  it("does not touch the state for the selection it already has", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 1 });
    const before = store.getState();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 1 });
    expect(store.getState()).toBe(before);
  });
});

describe("step 2 store: resolveSelection", () => {
  it("hands down null for no selection and for a fixture that is gone", async () => {
    const { store } = await openStep2();
    const { project } = store.getState();
    expect(resolveSelection(project, null)).toBeNull();
    expect(
      resolveSelection(project, { fixtureId: "nope", slotIndex: 0 }),
    ).toBeNull();
  });

  it("hands down the fixture alone for a slot that is gone", async () => {
    const { store } = await openStep2();
    const { project } = store.getState();
    for (const slotIndex of [4, -1, 1.5]) {
      expect(
        resolveSelection(project, { fixtureId: "det-rail", slotIndex }),
      ).toEqual({ fixtureId: "det-rail", slotIndex: null });
    }
  });

  it("hands down a valid selection as the same object", async () => {
    const { store } = await openStep2();
    const { project } = store.getState();
    const slot = { fixtureId: "det-rail", slotIndex: 3 };
    const fixture = { fixtureId: "table-1", slotIndex: null };
    expect(resolveSelection(project, slot)).toBe(slot);
    expect(resolveSelection(project, fixture)).toBe(fixture);
  });

  it("hands down null once unchecking removes the selected fixture", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 0 });
    store.getState().resetCleared();
    store.getState().toggleKeep("det-rail", false);
    const { project, selection } = store.getState();
    expect(project.fixtures.map((f) => f.id)).toEqual(["table-1"]);
    expect(resolveSelection(project, selection)).toBeNull();
  });
});

describe("step 2 store: notice", () => {
  it("is cleared by a step change", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().placeProduct("det-rail", 0, "boss-suit-jacket");
    expect(store.getState().notice).toEqual({
      kind: "replaced",
      added: "boss-suit-jacket",
      removed: "boss-suede-jacket",
    });
    store.getState().back();
    expect(store.getState().step).toBe(1);
    expect(store.getState().notice).toBeNull();
  });
});

describe("step 2 store: the draft", () => {
  it("opens a draft without touching the project, the history or the selection's meaning", async () => {
    const { store } = await openStep2();
    const { project, history } = store.getState();
    store.getState().startDraft("mannequin");
    expect(store.getState().draft).toEqual({
      type: "mannequin",
      columns: 1,
      depth: "wall",
    });
    expect(store.getState().project).toBe(project);
    expect(store.getState().history).toBe(history);
  });

  it("clears the selection and the notice when a draft starts", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 1 });
    store.getState().startDraft("rail");
    expect(store.getState().selection).toBeNull();
    expect(store.getState().notice).toBeNull();
  });

  it("changes nothing on a second click on the same type, and the settings stay", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().changeDraft({ columns: 6 });
    const before = store.getState();
    store.getState().startDraft("rail");
    expect(store.getState()).toBe(before);
  });

  it("switches to another type and keeps the depth", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().changeDraft({ depth: "front", columns: 6, height: 0.3 });
    store.getState().startDraft("table");
    expect(store.getState().draft).toEqual({
      type: "table",
      columns: 3,
      depth: "front",
    });
  });

  it("changes the open draft by the draft rules, and nothing without a draft", async () => {
    const { store } = await openStep2();
    const before = store.getState();
    store.getState().changeDraft({ columns: 2 });
    expect(store.getState()).toBe(before);
    store.getState().startDraft("table");
    store.getState().changeDraft({ columns: 5, height: Number.NaN });
    expect(store.getState().draft).toMatchObject({ columns: 3 });
    expect(store.getState().draft).not.toHaveProperty("height");
    store.getState().changeDraft({ columns: 4, height: 0.2 });
    expect(store.getState().draft).toMatchObject({ columns: 4, height: 0.2 });
  });

  it("closes with cancelDraft and writes nothing", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    const { project } = store.getState();
    store.getState().cancelDraft();
    expect(store.getState().draft).toBeNull();
    expect(store.getState().project).toBe(project);
    const before = store.getState();
    store.getState().cancelDraft();
    expect(store.getState()).toBe(before);
  });

  it("places the ghost at its start place, selects the first slot, closes the draft", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("mannequin");
    store.getState().placeDraft();
    const { project, selection, draft } = store.getState();
    expect(project.fixtures).toHaveLength(3);
    expect(project.fixtures[2]).toMatchObject({
      id: "id-2",
      type: "mannequin",
      origin: "added",
      depth: "wall",
      // 0.4 lies on the rail (0.2 to 0.5), so it takes the first gap from the left.
      x: 0,
      width: 0.11,
    });
    expect(selection).toEqual({ fixtureId: "id-2", slotIndex: 0 });
    expect(draft).toBeNull();
  });

  it("places at the pointer, the drawn bottom centre", async () => {
    const { store } = await openStep2({ fixtures: [] });
    store.getState().startDraft("rail");
    store.getState().placeDraft({ x: 0.5, y: 0.8 });
    const fixture = store.getState().project.fixtures[0];
    expect((fixture?.x ?? 0) + (fixture?.width ?? 0) / 2).toBeCloseTo(0.5);
    expect((fixture?.y ?? 0) + (fixture?.height ?? 0)).toBeCloseTo(0.8);
  });

  it("is one undo step", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().changeDraft({ columns: 2 });
    store.getState().placeDraft();
    expect(store.getState().project.fixtures).toHaveLength(3);
    store.getState().undo();
    expect(store.getState().project.fixtures).toHaveLength(2);
    expect(store.getState().selection).toBeNull();
  });

  it("puts a second fixture in the first free gap, not on top of the one before", async () => {
    const { store } = await openStep2({ fixtures: [] });
    store.getState().startDraft("rail");
    store.getState().placeDraft();
    store.getState().startDraft("table");
    store.getState().placeDraft();
    const [rail, table] = store.getState().project.fixtures;
    expect(rail?.x).toBe(0.4);
    // The rail covers 0.4 to 0.68; the table (0.3 wide) fits before it.
    expect(table?.x).toBe(0);
  });

  it("gives every new fixture its own id", async () => {
    const { store } = await openStep2({ fixtures: [] });
    store.getState().startDraft("rail");
    store.getState().placeDraft();
    store.getState().startDraft("rail");
    store.getState().placeDraft();
    const ids = store.getState().project.fixtures.map((f) => f.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("refuses the start place when no gap is left: the silent fallback is gone", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    const before = store.getState();
    store.getState().placeDraft();
    expect(store.getState().project).toBe(before.project);
    expect(store.getState().draft).toBe(before.draft);
  });

  it("refuses a taken place: nothing is placed and the draft stays open", async () => {
    const { store } = await openStep2({ fixtures: [] });
    store.getState().startDraft("rail");
    store.getState().placeDraft({ x: 0.5, y: 1 });
    store.getState().startDraft("table");
    const before = store.getState();
    // Over the rail (0.36 to 0.64, drawn on the wall): the same depth.
    store.getState().placeDraft({ x: 0.5, y: 1 });
    expect(store.getState().project).toBe(before.project);
    expect(store.getState().draft).toBe(before.draft);
  });

  it("places over a fixture of the other depth", async () => {
    const { store } = await openStep2({ fixtures: [] });
    store.getState().startDraft("rail");
    store.getState().placeDraft({ x: 0.5, y: 1 });
    store.getState().startDraft("table");
    store.getState().changeDraft({ depth: "front" });
    store.getState().placeDraft({ x: 0.5, y: 1 });
    expect(store.getState().project.fixtures).toHaveLength(2);
  });

  it("does nothing when the id is already in use, and the draft stays", async () => {
    const { world } = await openStep2();
    const store = createWallStore({
      storage: () => world.storage,
      newId: () => "table-1",
      api: world.api,
      images: world.images,
      prepareRender: world.prepare.prepare,
      brandPicture: ({ picture }) => Promise.resolve(picture),
    });
    store.getState().startDraft("rail");
    const before = store.getState();
    store.getState().placeDraft();
    expect(store.getState()).toBe(before);
    expect(store.getState().project.fixtures).toHaveLength(2);
  });

  it("is closed by a selection, but not by clearing it", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().select(null);
    expect(store.getState().draft).not.toBeNull();
    store.getState().select({ fixtureId: "det-rail", slotIndex: null });
    expect(store.getState().draft).toBeNull();
  });

  it("is closed by a change that selects, such as placing a product", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().placeNext("boss-suede-jacket");
    expect(store.getState().draft).toBeNull();
    expect(store.getState().selection).not.toBeNull();
  });

  it("is closed by leaving step 2 and is not persisted", async () => {
    const { world, store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().back();
    expect(store.getState().draft).toBeNull();
    store.getState().next();
    store.getState().startDraft("rail");
    expect(world.newStore("other").getState().draft).toBeNull();
  });

  it("is closed by a fresh start", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().startOver();
    expect(store.getState().draft).toBeNull();
  });
});

describe("step 2 store: moveFixture", () => {
  it("moves a fixture and clamps it into the region", async () => {
    const { store } = await openStep2();
    store.getState().moveFixture("det-rail", 0.5);
    expect(fixtureOf(store, "det-rail").x).toBe(0.5);
    store.getState().moveFixture("det-rail", 5);
    expect(fixtureOf(store, "det-rail").x).toBeCloseTo(0.7);
    store.getState().moveFixture("det-rail", -5);
    expect(fixtureOf(store, "det-rail").x).toBe(0);
  });

  it("changes nothing for an unknown id, a position that is not a number or the same x", async () => {
    const { store } = await openStep2();
    const before = store.getState();
    store.getState().moveFixture("nope", 0.5);
    store.getState().moveFixture("det-rail", Number.NaN);
    store.getState().moveFixture("det-rail", 0.2);
    expect(store.getState()).toBe(before);
  });
});

describe("step 2 store: setFixtureColumns", () => {
  it("changes columns and width, keeps the anchored edge and selects the fixture alone", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 2 });
    store.getState().setFixtureColumns("det-rail", 6, "left");
    const rail = fixtureOf(store, "det-rail");
    expect(rail.columns).toBe(6);
    expect(rail.slots).toHaveLength(6);
    expect(rail.width).toBeCloseTo(0.45);
    expect(rail.x).toBe(0.2);
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: null,
    });
    store.getState().setFixtureColumns("det-rail", 4, "right");
    expect(fixtureOf(store, "det-rail").x).toBeCloseTo(0.35);
  });

  it("changes nothing, selection included, for a count that is not allowed or the current one", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 2 });
    const before = store.getState();
    store.getState().setFixtureColumns("det-rail", 3, "left");
    store.getState().setFixtureColumns("det-rail", 4, "left");
    store.getState().setFixtureColumns("nope", 2, "left");
    expect(store.getState()).toBe(before);
  });
});

describe("step 2 store: setFixtureDepth", () => {
  it("sets the depth and ignores the current one", async () => {
    const { store } = await openStep2();
    store.getState().setFixtureDepth("table-1", "front");
    expect(fixtureOf(store, "table-1").depth).toBe("front");
    const before = store.getState();
    store.getState().setFixtureDepth("table-1", "front");
    store.getState().setFixtureDepth("nope", "front");
    expect(store.getState()).toBe(before);
  });
});

describe("step 2 store: setFixtureDepth and the floor", () => {
  const hangingRail = (): Fixture => ({
    ...createFixture({
      id: "hanger",
      type: "rail",
      origin: "added",
      x: 0.6,
      width: 0.2,
      y: 0.1,
      height: 0.3,
    }),
  });

  it("puts an added rail that comes forward on the floor line, and one undo restores both", async () => {
    const { store } = await openStep2({
      fixtures: [{ ...detectedRail(), y: 0.5, height: 0.27 }, hangingRail()],
    });
    const before = fixtureOf(store, "hanger");
    store.getState().setFixtureDepth("hanger", "front");
    const after = fixtureOf(store, "hanger");
    expect(after.depth).toBe("front");
    expect(after.height).toBe(0.3);
    // The detected rail's box ends at 0.77, so that is the floor line, not the region's edge.
    expect((after.y ?? 0) + (after.height ?? 0)).toBeCloseTo(0.77, 12);
    store.getState().undo();
    expect(fixtureOf(store, "hanger")).toEqual(before);
  });

  it("leaves the box of a detected rail that comes forward, and of an added one that goes back", async () => {
    const detected = { ...detectedRail(), y: 0.2, height: 0.3 };
    const { store } = await openStep2({
      fixtures: [detected, { ...hangingRail(), depth: "front" }],
    });
    store.getState().setFixtureDepth("det-rail", "front");
    expect(fixtureOf(store, "det-rail")).toMatchObject({ y: 0.2, height: 0.3 });
    store.getState().setFixtureDepth("hanger", "wall");
    expect(fixtureOf(store, "hanger")).toMatchObject({ y: 0.1, height: 0.3 });
  });
});

describe("step 2 store: the finish", () => {
  it("keeps the draft's finish through a switch to a type that can carry it, and drops it for a mannequin", async () => {
    const { store } = await openStep2();
    store.getState().startDraft("rail");
    store.getState().changeDraft({ finish: "brass" });
    store.getState().startDraft("table");
    expect(store.getState().draft).toMatchObject({
      type: "table",
      finish: "brass",
    });
    store.getState().startDraft("mannequin");
    expect(store.getState().draft).not.toHaveProperty("finish");
    store.getState().startDraft("shelf");
    expect(store.getState().draft).not.toHaveProperty("finish");
  });

  it("places a draft with its finish, and takes the finish away again", async () => {
    const { store } = await openStep2({ detected: [], fixtures: [] });
    store.getState().startDraft("table");
    store.getState().changeDraft({ finish: "oak" });
    store.getState().changeDraft({ finish: null });
    expect(store.getState().draft).not.toHaveProperty("finish");
    store.getState().changeDraft({ finish: "oak" });
    store.getState().placeDraft();
    expect(store.getState().project.fixtures).toHaveLength(1);
    expect(store.getState().project.fixtures[0]).toMatchObject({
      origin: "added",
      finish: "oak",
    });
  });

  it("sets a finish in one undo step and keeps the selection", async () => {
    const { store } = await openStep2();
    const selection = { fixtureId: "table-1", slotIndex: 0 };
    store.getState().select(selection);
    const pastBefore = store.getState().history.past.length;
    store.getState().setFixtureFinish("table-1", "brass");
    expect(fixtureOf(store, "table-1").finish).toBe("brass");
    expect(store.getState().selection).toEqual(selection);
    expect(store.getState().history.past.length).toBe(pastBefore + 1);
    store.getState().undo();
    expect(fixtureOf(store, "table-1")).not.toHaveProperty("finish");
    store.getState().redo();
    expect(fixtureOf(store, "table-1").finish).toBe("brass");
    store.getState().setFixtureFinish("table-1", null);
    expect(fixtureOf(store, "table-1")).not.toHaveProperty("finish");
  });

  it("changes nothing for the same finish, an unknown id or a fixture from the photo", async () => {
    const { store } = await openStep2();
    store.getState().setFixtureFinish("table-1", "oak");
    const before = store.getState();
    store.getState().setFixtureFinish("table-1", "oak");
    store.getState().setFixtureFinish("nope", "oak");
    store.getState().setFixtureFinish("det-rail", "oak");
    store.getState().setFixtureFinish("det-rail", null);
    expect(store.getState()).toBe(before);
  });
});

describe("step 2 store: removeFixture", () => {
  it("removes an added fixture and clears the selection that pointed at it", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "table-1", slotIndex: 0 });
    store.getState().removeFixture("table-1");
    expect(store.getState().project.fixtures.map((f) => f.id)).toEqual([
      "det-rail",
    ]);
    expect(store.getState().selection).toBeNull();
  });

  it("keeps a selection that points at another fixture", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 1 });
    store.getState().removeFixture("table-1");
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 1,
    });
  });

  it("changes nothing for a detected fixture or an unknown id", async () => {
    const { store } = await openStep2();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 1 });
    const before = store.getState();
    store.getState().removeFixture("det-rail");
    store.getState().removeFixture("nope");
    expect(store.getState()).toBe(before);
  });
});

describe("step 2 store: placeProduct", () => {
  it("fills an empty slot with the first display and selects the slot", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("det-rail", 1, "boss-suede-jacket");
    expect(fixtureOf(store, "det-rail").slots[1]).toEqual({
      productId: "boss-suede-jacket",
      display: "hanging_front",
      quantity: 3,
    });
    // A placement into an empty slot moves on to the next empty one.
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 2,
    });
  });

  it("swaps the product on an occupied slot and keeps display and quantity", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("table-1", 0, "boss-knit-polo");
    store.getState().setDisplay("table-1", 0, "folded_stack");
    store.getState().setQuantity("table-1", 0, 5);
    store.getState().placeProduct("table-1", 0, "boss-shirt");
    expect(fixtureOf(store, "table-1").slots[0]).toEqual({
      productId: "boss-shirt",
      display: "folded_stack",
      quantity: 5,
    });
  });

  it("ignores a product that is not in the collection", async () => {
    const { store } = await openStep2();
    const before = store.getState();
    store.getState().placeProduct("det-rail", 0, "hat");
    expect(store.getState()).toBe(before);
  });

  it("changes nothing for an unknown fixture or a slot that does not exist", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().select(null);
    const before = store.getState();
    store.getState().placeProduct("nope", 0, "boss-suede-jacket");
    store.getState().placeProduct("det-rail", 9, "boss-suede-jacket");
    store.getState().placeProduct("det-rail", 0.5, "boss-suede-jacket");
    expect(store.getState()).toBe(before);
  });

  it("selects the slot that already holds the product and writes no project", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().select(null);
    const { project } = store.getState();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    expect(store.getState().project).toBe(project);
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 0,
    });
  });
});

describe("step 2 store: placeNext", () => {
  it("fills the first empty slot that takes the product, fixtures and slots in order", async () => {
    const { store } = await openStep2();
    store.getState().placeNext("boss-suede-jacket");
    store.getState().placeNext("boss-suit-jacket");
    expect(
      fixtureOf(store, "det-rail").slots.map((slot) => slot?.productId ?? null),
    ).toEqual(["boss-suede-jacket", "boss-suit-jacket", null, null]);
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 2,
    });
  });

  it("six clicks fill a six-slot rail", async () => {
    const six = {
      ...detectedRail(),
      width: 0.6,
      columns: 6,
      slots: Array.from({ length: 6 }, () => null),
    };
    const { store } = await openStep2({ fixtures: [six] });
    [
      "boss-suede-jacket",
      "boss-suit-jacket",
      "boss-knit-polo",
      "boss-suit-trousers",
      "boss-suede-jacket",
      "boss-suit-jacket",
    ].forEach((id) => {
      store.getState().placeNext(id);
    });
    expect(
      fixtureOf(store, "det-rail").slots.every((slot) => slot !== null),
    ).toBe(true);
  });

  it("goes on to the next fixture when one is full", async () => {
    const { store } = await openStep2();
    [0, 1, 2, 3].forEach((slot) => {
      store.getState().placeProduct("det-rail", slot, "boss-suede-jacket");
    });
    store.getState().placeNext("boss-knit-polo");
    expect(fixtureOf(store, "table-1").slots[0]?.productId).toBe(
      "boss-knit-polo",
    );
  });

  it("says so when no slot is free, and changes no project", async () => {
    const { store } = await openStep2({ fixtures: [detectedRail()] });
    [0, 1, 2, 3].forEach((slot) => {
      store.getState().placeProduct("det-rail", slot, "boss-suede-jacket");
    });
    const before = store.getState().project;
    store.getState().placeNext("boss-knit-polo");
    expect(store.getState().project).toBe(before);
    expect(store.getState().notice).toEqual({
      kind: "full",
      productId: "boss-knit-polo",
    });
  });

  it("skips slots that do not take the product", async () => {
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.2,
      width: 0.1,
    });
    const { store } = await openStep2({ fixtures: [mannequin] });
    store.getState().placeNext("boss-trousers");
    expect(fixtureOf(store, "m").slots[1]?.productId).toBe("boss-trousers");
  });
});

describe("step 2 store: display, quantity and clearing", () => {
  it("sets the display, the stack quantity and clears the slot", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("table-1", 1, "boss-knit-polo");
    store.getState().setDisplay("table-1", 1, "folded_stack");
    expect(fixtureOf(store, "table-1").slots[1]).toMatchObject({
      display: "folded_stack",
      quantity: 3,
    });
    store.getState().setQuantity("table-1", 1, 9);
    expect(fixtureOf(store, "table-1").slots[1]?.quantity).toBe(6);
    store.getState().clearSlot("table-1", 1);
    expect(fixtureOf(store, "table-1").slots[1]).toBeNull();
  });

  it("leaves the selection alone", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("table-1", 1, "boss-knit-polo");
    store.getState().select({ fixtureId: "det-rail", slotIndex: 0 });
    store.getState().setDisplay("table-1", 1, "flat");
    store.getState().clearSlot("table-1", 1);
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 0,
    });
  });

  it("changes nothing for an empty slot, a display the type does not allow or a quantity on a single piece", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().placeProduct("table-1", 0, "boss-knit-polo");
    const before = store.getState();
    store.getState().setDisplay("det-rail", 1, "hanging_side");
    store.getState().setDisplay("det-rail", 0, "flat");
    store.getState().setDisplay("det-rail", 0, "hanging_front");
    store.getState().setQuantity("table-1", 0, 4);
    store.getState().clearSlot("det-rail", 3);
    expect(store.getState()).toBe(before);
  });
});

/** The table's first two slots hold stacks of knit of the given sizes. */
async function openWithStacks(first: number, second: number): Promise<Setup> {
  const setup = await openStep2();
  const { store } = setup;
  [first, second].forEach((quantity, slotIndex) => {
    store.getState().placeProduct("table-1", slotIndex, "boss-knit-polo");
    store.getState().setDisplay("table-1", slotIndex, "folded_stack");
    store.getState().setQuantity("table-1", slotIndex, quantity);
  });
  return setup;
}

const stackOf = (quantity: number): Placement => ({
  productId: "boss-knit-polo",
  display: "folded_stack",
  quantity,
});

const TABLE_FROM = { fixtureId: "table-1", slotIndex: 0 };
const TABLE_TO = { fixtureId: "table-1", slotIndex: 1 };

describe("step 2 store: merging stacks", () => {
  it("merges a stack into one of the same product, selects the target and says so", async () => {
    const { store } = await openWithStacks(2, 3);
    store.getState().moveGarment(TABLE_FROM, TABLE_TO);
    expect(fixtureOf(store, "table-1").slots.slice(0, 2)).toEqual([
      null,
      stackOf(5),
    ]);
    expect(store.getState().selection).toEqual(TABLE_TO);
    expect(store.getState().notice).toEqual({
      kind: "merged",
      productId: "boss-knit-polo",
      quantity: 5,
      rest: 0,
    });
  });

  it("names the rest that stays at the old place", async () => {
    const { store } = await openWithStacks(4, 3);
    store.getState().moveGarment(TABLE_FROM, TABLE_TO);
    expect(fixtureOf(store, "table-1").slots.slice(0, 2)).toEqual([
      stackOf(2),
      stackOf(5),
    ]);
    expect(store.getState().notice).toEqual({
      kind: "merged",
      productId: "boss-knit-polo",
      quantity: 5,
      rest: 2,
    });
  });

  it("warns and changes nothing when the target stack has no room", async () => {
    const { store } = await openWithStacks(3, 6);
    const before = store.getState().project;
    store.getState().moveGarment(TABLE_FROM, TABLE_TO);
    expect(store.getState().project).toBe(before);
    expect(store.getState().notice).toEqual({ kind: "stackFull" });
  });

  it("neither merges nor warns for a stack dropped on its own slot", async () => {
    const { store } = await openWithStacks(3, 6);
    const before = store.getState();
    store.getState().moveGarment(TABLE_TO, TABLE_TO);
    expect(store.getState()).toBe(before);
  });

  it("swaps stacks of different products without a notice", async () => {
    const { store } = await openWithStacks(3, 3);
    store.getState().placeProduct("table-1", 1, "boss-shirt");
    store.getState().moveGarment(TABLE_FROM, TABLE_TO);
    expect(fixtureOf(store, "table-1").slots[0]?.productId).toBe("boss-shirt");
    expect(store.getState().notice).toBeNull();
  });

  it("can be undone", async () => {
    const { store } = await openWithStacks(2, 3);
    store.getState().moveGarment(TABLE_FROM, TABLE_TO);
    store.getState().undo();
    expect(fixtureOf(store, "table-1").slots.slice(0, 2)).toEqual([
      stackOf(2),
      stackOf(3),
    ]);
  });
});

describe("step 2 store: setLight", () => {
  it("sets and clamps the light", async () => {
    const { store } = await openStep2();
    store.getState().setLight({ kelvin: 5000 });
    expect(store.getState().project.light).toEqual({
      kelvin: 5000,
      intensity: 80,
    });
    store.getState().setLight({ kelvin: 100, intensity: 1000 });
    expect(store.getState().project.light).toEqual({
      kelvin: 2700,
      intensity: 100,
    });
  });

  it("changes nothing for NaN or the stored light", async () => {
    const { store } = await openStep2();
    const before = store.getState();
    store.getState().setLight({ kelvin: Number.NaN });
    store.getState().setLight({ kelvin: 3500, intensity: 80 });
    expect(store.getState()).toBe(before);
  });
});

describe("step 2 store: persistence and the gate", () => {
  it("reads fixtures and light back in a second store, but not the selection", async () => {
    const { world, store } = await openStep2();
    store.getState().startDraft("shelf");
    store.getState().placeDraft();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().setLight({ kelvin: 4200, intensity: 60 });
    expect(store.getState().selection).not.toBeNull();
    const second = world.newStore("other").getState();
    expect(second.project.fixtures).toEqual(store.getState().project.fixtures);
    expect(second.project.light).toEqual({ kelvin: 4200, intensity: 60 });
    expect(second.selection).toBeNull();
  });

  it("opens step 3 with the first placement and closes it with the last one cleared, with only detected fixtures", async () => {
    const { store } = await openStep2({ fixtures: [detectedRail()] });
    store.getState().next();
    expect(store.getState().step).toBe(2);
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().placeProduct("det-rail", 1, "boss-knit-polo");
    store.getState().next();
    expect(store.getState().step).toBe(3);
    store.getState().clearSlot("det-rail", 1);
    expect(store.getState().step).toBe(3);
    store.getState().clearSlot("det-rail", 0);
    expect(store.getState().step).toBe(2);
    store.getState().goToStep(3);
    expect(store.getState().step).toBe(2);
  });

  it("opens step 3 with an added fixture alone and keeps it open when the last placement is cleared", async () => {
    const { store } = await openStep2();
    store.getState().next();
    expect(store.getState().step).toBe(3);
    store.getState().back();
    store.getState().placeProduct("table-1", 0, "boss-knit-polo");
    store.getState().next();
    store.getState().clearSlot("table-1", 0);
    expect(store.getState().step).toBe(3);
    store.getState().removeFixture("table-1");
    expect(store.getState().step).toBe(2);
  });

  it("closes step 3 when removing a fixture takes the last placement with it", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("table-1", 0, "boss-knit-polo");
    store.getState().next();
    expect(store.getState().step).toBe(3);
    store.getState().removeFixture("table-1");
    expect(store.getState().step).toBe(2);
  });

  it("closes step 3 when fewer columns drop the last placement", async () => {
    const { store } = await openStep2({ fixtures: [detectedRail()] });
    store.getState().placeProduct("det-rail", 3, "boss-suede-jacket");
    store.getState().next();
    expect(store.getState().step).toBe(3);
    store.getState().setFixtureColumns("det-rail", 2, "left");
    expect(store.getState().step).toBe(2);
  });

  it("keeps step 3 open when a column that survives holds the last placement", async () => {
    const { store } = await openStep2();
    store.getState().placeProduct("det-rail", 1, "boss-suede-jacket");
    store.getState().next();
    store.getState().setFixtureColumns("det-rail", 2, "left");
    expect(store.getState().step).toBe(3);
  });
});
