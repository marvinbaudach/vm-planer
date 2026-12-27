import {
  COLLECTIONS,
  MAX_WALL_GUIDELINE_CHARS,
  collectionById,
  collectionOf,
  createFixture,
  type Fixture,
  type Project,
  type Proposal,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it, vi } from "vitest";
import type { WallState } from "../../src/wall/store.ts";
import { noticeText } from "../../src/wall/step2/labels.ts";
import { deferred } from "./fake-api.ts";
import { createWorld, persist, putGatedProject, type World } from "./world.ts";
import { TEST_COLLECTION_ID } from "./test-collection.ts";
import { TEST_HAT } from "./test-hat.ts";

// The catalogue knows one hat, in Akris's collection: no brand sells one any more.
vi.mock(
  "../../../../packages/wall/src/collections/index.ts",
  async (importOriginal) => {
    const { withTestHat } = await import("./test-hat.ts");
    return withTestHat(await importOriginal());
  },
);

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });
const mannequin = (): Fixture =>
  createFixture({
    id: "m",
    type: "mannequin",
    origin: "added",
    x: 0.6,
    width: 0.1,
  });

const PROPOSAL: Proposal = {
  placements: [
    {
      fixtureId: "det-rail",
      slotIndex: 0,
      productId: "boss-suede-jacket",
      display: "hanging_front",
      quantity: 3,
      reason: "Der Mantel führt die Stange an.",
    },
  ],
  notes: [],
};

type Setup = { readonly world: World; readonly store: StoreApi<WallState> };

async function open(
  overrides: Partial<Project> = {},
  handlers: Parameters<typeof createWorld>[0] = {},
): Promise<Setup> {
  const world = createWorld(handlers);
  const project = await putGatedProject(world.images, {
    fixtures: [rail(), mannequin()],
    ...overrides,
  });
  persist(world, { step: 2, project });
  return { world, store: world.newStore() };
}

const slotsOf = (store: StoreApi<WallState>): (string | null)[] =>
  store
    .getState()
    .project.fixtures.flatMap((f) => f.slots.map((s) => s?.productId ?? null));

describe("chooseCollection", () => {
  it("is the open collection, and a switch sets the id and empties every slot", async () => {
    const { store } = await open({ proposal: PROPOSAL });
    expect(collectionOf(store.getState().project).id).toBe(TEST_COLLECTION_ID);
    expect(store.getState().project.proposal).toEqual(PROPOSAL);
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().placeProduct("m", 1, "boss-trousers");
    store.getState().chooseCollection("akris");
    const { project, notice } = store.getState();
    expect(project.collectionId).toBe("akris");
    expect(slotsOf(store).every((slot) => slot === null)).toBe(true);
    expect(project.proposal).toBeUndefined();
    expect(project.fixtures.map(({ id }) => id)).toEqual(["det-rail", "m"]);
    expect(notice).toEqual({ kind: "collection", count: 2 });
  });

  it("says nothing when nothing was placed, and does nothing for the active collection", async () => {
    const { store } = await open();
    store.getState().chooseCollection("boss");
    expect(store.getState().history.past).toHaveLength(0);
    store.getState().chooseCollection("ralphlauren");
    expect(store.getState().project.collectionId).toBe("ralphlauren");
    expect(store.getState().notice).toBeNull();
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().chooseCollection("ralphlauren");
    expect(store.getState().history.past).toHaveLength(1);
  });

  it("takes the product of the active collection only, by place and by place-next", async () => {
    const { store } = await open({ collectionId: "akris" });
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    expect(slotsOf(store).every((slot) => slot === null)).toBe(true);
    store.getState().placeNext("boss-suede-jacket");
    expect(slotsOf(store).every((slot) => slot === null)).toBe(true);
    store.getState().placeProduct("det-rail", 0, "akris-coat");
    expect(slotsOf(store)[0]).toBe("akris-coat");
    store.getState().placeNext(TEST_HAT.id);
    expect(store.getState().project.fixtures[1]?.slots[2]?.productId).toBe(
      TEST_HAT.id,
    );
  });

  it("is one undo step: one undo brings brand and pieces back, one redo goes forward", async () => {
    const { store } = await open({ proposal: PROPOSAL });
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    const before = store.getState().project;
    store.getState().chooseCollection("maxmara");
    expect(store.getState().project.proposal).toBeUndefined();
    store.getState().undo();
    expect(store.getState().project.collectionId).toBe(TEST_COLLECTION_ID);
    expect(store.getState().project.fixtures).toEqual(before.fixtures);
    expect(store.getState().project.proposal).toEqual(PROPOSAL);
    store.getState().redo();
    expect(store.getState().project.collectionId).toBe("maxmara");
    expect(slotsOf(store).every((slot) => slot === null)).toBe(true);
    expect(store.getState().project.proposal).toBeUndefined();
  });

  it("is refused while the AI stocks, and the answer lands in the collection it was asked for", async () => {
    const answer = deferred<{ ok: true; value: Proposal }>();
    const { world, store } = await open({}, { arrange: () => answer.promise });
    const run = store.getState().arrange();
    store.getState().chooseCollection("akris");
    expect(store.getState().project.collectionId).toBe(TEST_COLLECTION_ID);
    expect(world.api.arrangeCalls[0]?.collection).toBe("boss");
    answer.resolve({ ok: true, value: PROPOSAL });
    await run;
    expect(store.getState().project.fixtures[0]?.slots[0]?.productId).toBe(
      "boss-suede-jacket",
    );
  });

  it("keeps the brand when the arrangement is reset", async () => {
    const { store } = await open({ collectionId: "ralphlauren" });
    store.getState().placeProduct("det-rail", 0, "ralphlauren-coat");
    store.getState().resetArrangement();
    expect(store.getState().project.collectionId).toBe("ralphlauren");
    expect(slotsOf(store).every((slot) => slot === null)).toBe(true);
  });

  it("writes the notice of the page, one place or several", () => {
    expect(noticeText({ kind: "collection", count: 3 }, [])).toBe(
      "Neue Marke: 3 Plätze geleert. «Rückgängig» holt die Bestückung zurück.",
    );
    expect(noticeText({ kind: "collection", count: 1 }, [])).toBe(
      "Neue Marke: 1 Platz geleert. «Rückgängig» holt die Bestückung zurück.",
    );
  });
});

describe("the guideline in its three states", () => {
  it("is null for an untouched text and follows the brand into the arrange call", async () => {
    const { world, store } = await open(
      {},
      { arrange: () => Promise.resolve({ ok: true, value: PROPOSAL }) },
    );
    expect(store.getState().guideline).toBeNull();
    store.getState().chooseCollection("ralphlauren");
    await store.getState().arrange();
    expect(world.api.arrangeCalls[0]?.guideline).toBe(
      collectionById("ralphlauren").guideline,
    );
    expect(world.api.arrangeCalls[0]?.collection).toBe("ralphlauren");
  });

  it("keeps a text the user wrote through a switch, and sends it", async () => {
    const { world, store } = await open(
      {},
      { arrange: () => Promise.resolve({ ok: true, value: PROPOSAL }) },
    );
    store.getState().setGuideline("Nur Mäntel.");
    store.getState().chooseCollection("maxmara");
    expect(store.getState().guideline).toBe("Nur Mäntel.");
    await store.getState().arrange();
    expect(world.api.arrangeCalls[0]?.guideline).toBe("Nur Mäntel.");
  });

  it("stores the active example as null, also when it is typed or reset to", async () => {
    const { store } = await open({ collectionId: "akris" });
    store.getState().setGuideline("Nur Mäntel.");
    store.getState().setGuideline(collectionById("akris").guideline);
    expect(store.getState().guideline).toBeNull();
    store.getState().setGuideline(collectionById("boss").guideline);
    expect(store.getState().guideline).toBe(collectionById("boss").guideline);
  });

  it("is cut to the limit", async () => {
    const { store } = await open();
    store.getState().setGuideline("x".repeat(MAX_WALL_GUIDELINE_CHARS + 5));
    expect(store.getState().guideline).toHaveLength(MAX_WALL_GUIDELINE_CHARS);
  });

  it("reads an old stored state: the old example is null, a text of any collection's example is null, the project stays", async () => {
    for (const { id, guideline } of COLLECTIONS) {
      const world = createWorld();
      const project = await putGatedProject(world.images, {
        fixtures: [rail()],
      });
      world.storage.setItem(
        "wall-configurator",
        JSON.stringify({ state: { step: 2, project, guideline }, version: 1 }),
      );
      const state = world.newStore().getState();
      expect(state.guideline, id).toBeNull();
      expect(state.project.fixtures).toHaveLength(1);
    }
  });

  it("reads a stored own text and persists the brand with the project", async () => {
    const { world, store } = await open();
    store.getState().setGuideline("Nur Mäntel.");
    store.getState().chooseCollection("akris");
    const reloaded = world.newStore().getState();
    expect(reloaded.guideline).toBe("Nur Mäntel.");
    expect(reloaded.project.collectionId).toBe("akris");
  });
});
