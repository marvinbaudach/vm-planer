import {
  MAX_WALL_GUIDELINE_CHARS,
  createFixture,
  maxReachableStep,
  reasonFor,
  type Fixture,
  type Project,
  type Proposal,
  type ProposedPlacement,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import type { WallState } from "../../src/wall/store.ts";
import { deferred } from "./fake-api.ts";
import { createWorld, persist, putGatedProject, type World } from "./world.ts";
import { EXAMPLE_GUIDELINE } from "./test-collection.ts";

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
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

const COAT: ProposedPlacement = {
  fixtureId: "det-rail",
  slotIndex: 0,
  productId: "boss-suede-jacket",
  display: "hanging_front",
  quantity: 3,
  reason: "Der Veloursjacke Malbano führt die Stange an.",
};

const KNIT: ProposedPlacement = {
  fixtureId: "table-1",
  slotIndex: 1,
  productId: "boss-knit-polo",
  display: "folded_stack",
  quantity: 3,
  reason: "Strick liegt als Stapel.",
};

const PROPOSAL: Proposal = {
  placements: [COAT, KNIT],
  notes: ["Kein Regal vorhanden."],
};

const ok = (value: Proposal): Promise<ApiResult<Proposal>> =>
  Promise.resolve({ ok: true, value });

type Setup = { readonly world: World; readonly store: StoreApi<WallState> };

async function open(
  handlers: Parameters<typeof createWorld>[0] = { arrange: () => ok(PROPOSAL) },
  overrides: Partial<Project> = {},
): Promise<Setup> {
  const world = createWorld(handlers);
  const project = await putGatedProject(world.images, {
    detected: [
      { id: "det-rail", type: "rail", x: 0.1, width: 0.3, keep: true },
    ],
    fixtures: [rail(), table()],
    ...overrides,
  });
  persist(world, { step: 2, project });
  return { world, store: world.newStore() };
}

describe("arrange", () => {
  it("sends the guideline and the fixtures", async () => {
    const { world, store } = await open();
    await store.getState().arrange();
    expect(world.api.arrangeCalls).toHaveLength(1);
    expect(world.api.arrangeCalls[0]?.guideline).toBe(EXAMPLE_GUIDELINE);
    expect(world.api.arrangeCalls[0]?.fixtures).toEqual([rail(), table()]);
  });

  it("sets the slots, the proposal and the notice, and opens step 3", async () => {
    const { store } = await open();
    store.getState().select({ fixtureId: "det-rail", slotIndex: 2 });
    await store.getState().arrange();
    const state = store.getState();
    expect(state.project.fixtures[0]?.slots[0]).toEqual({
      productId: "boss-suede-jacket",
      display: "hanging_front",
      quantity: 3,
    });
    expect(state.project.fixtures[1]?.slots[1]?.productId).toBe(
      "boss-knit-polo",
    );
    expect(state.project.proposal).toEqual(PROPOSAL);
    expect(state.notice).toEqual({ kind: "arranged", count: 2 });
    expect(state.selection).toBeNull();
    expect(state.arrangeActivity.status).toBe("idle");
    expect(maxReachableStep(state.project)).toBe(3);
    expect(state.step).toBe(2);
    state.goToStep(3);
    expect(store.getState().step).toBe(3);
  });

  it("replaces the whole stocking", async () => {
    const { store } = await open();
    store.getState().placeProduct("det-rail", 3, "boss-suit-trousers");
    await store.getState().arrange();
    expect(store.getState().project.fixtures[0]?.slots[3]).toBeNull();
  });

  it("keeps the wall and holds the failure when the call fails", async () => {
    const { store } = await open({
      arrange: () =>
        Promise.resolve({
          ok: false,
          code: "rate_limited",
          retryAfterSeconds: 90,
        }),
    });
    store.getState().placeProduct("det-rail", 0, "boss-suit-jacket");
    const before = store.getState().project;
    await store.getState().arrange();
    expect(store.getState().project).toBe(before);
    expect(store.getState().arrangeActivity).toEqual({
      status: "failed",
      code: "rate_limited",
      retryAfterSeconds: 90,
    });
  });

  it("does nothing while it runs", async () => {
    const answer = deferred<ApiResult<Proposal>>();
    const { world, store } = await open({ arrange: () => answer.promise });
    const first = store.getState().arrange();
    expect(store.getState().arrangeActivity.status).toBe("running");
    await store.getState().arrange();
    expect(world.api.arrangeCalls).toHaveLength(1);
    answer.resolve({ ok: true, value: PROPOSAL });
    await first;
    expect(store.getState().arrangeActivity.status).toBe("idle");
  });

  it("lets no edit through while it runs", async () => {
    const answer = deferred<ApiResult<Proposal>>();
    const { store } = await open({ arrange: () => answer.promise });
    const running = store.getState().arrange();
    const before = store.getState().project;
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().placeNext("boss-suede-jacket");
    store.getState().moveFixture("table-1", 0.5);
    store.getState().startDraft("table");
    store.getState().placeDraft();
    store.getState().clearSlot("det-rail", 0);
    store.getState().setLight({ kelvin: 3000 });
    store.getState().undo();
    store.getState().resetArrangement();
    expect(store.getState().project).toBe(before);
    expect(store.getState().history.past).toEqual([]);
    expect(store.getState().draft).toBeNull();
    answer.resolve({ ok: true, value: PROPOSAL });
    await running;
    expect(store.getState().project.fixtures[0]?.slots[0]?.productId).toBe(
      "boss-suede-jacket",
    );
  });

  it("closes an open draft when it starts, and opens none while it runs", async () => {
    const answer = deferred<ApiResult<Proposal>>();
    const { store } = await open({ arrange: () => answer.promise });
    store.getState().startDraft("rail");
    const running = store.getState().arrange();
    expect(store.getState().draft).toBeNull();
    store.getState().startDraft("rail");
    expect(store.getState().draft).toBeNull();
    answer.resolve({ ok: true, value: PROPOSAL });
    await running;
  });

  it("leaves the wall as it was when it is cancelled", async () => {
    const answer = deferred<ApiResult<Proposal>>();
    const { store } = await open({ arrange: () => answer.promise });
    store.getState().placeProduct("det-rail", 3, "boss-suit-trousers");
    const before = store.getState().project;
    const landings = store.getState().arrangeLandings;
    const running = store.getState().arrange();
    store.getState().cancelArrange();
    expect(store.getState().arrangeActivity).toEqual({ status: "idle" });
    answer.resolve({ ok: true, value: PROPOSAL });
    await running;
    expect(store.getState().project).toBe(before);
    expect(store.getState().arrangeActivity).toEqual({ status: "idle" });
    expect(store.getState().arrangeLandings).toBe(landings);
    // Edits work again.
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    expect(store.getState().project).not.toBe(before);
  });

  it("can run again after a cancel", async () => {
    const { world, store } = await open();
    const running = store.getState().arrange();
    store.getState().cancelArrange();
    await running;
    await store.getState().arrange();
    expect(world.api.arrangeCalls).toHaveLength(2);
    expect(store.getState().project.proposal).toEqual(PROPOSAL);
  });

  it("counts a landed answer, and undo restores the wall before it", async () => {
    const { store } = await open();
    store.getState().placeProduct("det-rail", 3, "boss-suit-trousers");
    const before = store.getState().project;
    await store.getState().arrange();
    expect(store.getState().arrangeLandings).toBe(1);
    store.getState().undo();
    expect(store.getState().project.fixtures).toBe(before.fixtures);
    expect(store.getState().project.proposal).toBeUndefined();
    expect(store.getState().arrangeLandings).toBe(1);
  });

  it("does nothing when no fixture has a slot", async () => {
    const { world, store } = await open(undefined, {
      detected: [],
      fixtures: [
        createFixture({
          id: "cab",
          type: "cabinet",
          origin: "detected",
          x: 0,
          width: 0.1,
        }),
      ],
    });
    await store.getState().arrange();
    expect(world.api.arrangeCalls).toHaveLength(0);
    expect(store.getState().arrangeActivity.status).toBe("idle");
  });

  it("drops an answer for a project that was replaced meanwhile", async () => {
    const answer = deferred<ApiResult<Proposal>>();
    const { store } = await open({ arrange: () => answer.promise });
    const running = store.getState().arrange();
    store.getState().startOver();
    const fresh = store.getState().project;
    expect(store.getState().arrangeActivity.status).toBe("idle");
    answer.resolve({ ok: true, value: PROPOSAL });
    await running;
    expect(store.getState().project).toBe(fresh);
    expect(store.getState().notice).toBeNull();
    expect(store.getState().arrangeActivity.status).toBe("idle");
  });

  it("lets a new project run while the old one's answer is outstanding", async () => {
    const answers = [
      deferred<ApiResult<Proposal>>(),
      deferred<ApiResult<Proposal>>(),
    ];
    let call = 0;
    const { world, store } = await open({
      arrange: () =>
        answers[call++]?.promise ?? Promise.reject(new Error("no answer")),
    });
    const old = store.getState().arrange();
    store.getState().startOver();
    store.getState().startDraft("table");
    store.getState().placeDraft();
    const second = store.getState().arrange();
    expect(world.api.arrangeCalls).toHaveLength(2);
    expect(world.api.arrangeCalls[0]?.signal?.aborted).toBe(true);
    const fixtureId = store.getState().project.fixtures[0]?.id ?? "";
    answers[0]?.resolve({ ok: true, value: PROPOSAL });
    answers[1]?.resolve({
      ok: true,
      value: {
        placements: [{ ...KNIT, fixtureId, slotIndex: 0 }],
        notes: [],
      },
    });
    await Promise.all([old, second]);
    expect(store.getState().project.fixtures[0]?.slots[0]?.productId).toBe(
      "boss-knit-polo",
    );
    expect(store.getState().arrangeActivity.status).toBe("idle");
  });
});

describe("reasons", () => {
  it("go when the slot is changed by hand", async () => {
    const { store } = await open();
    await store.getState().arrange();
    const slot = { fixtureId: "det-rail", slotIndex: 0 };
    expect(reasonFor(store.getState().project, slot)).toBe(
      "Der Veloursjacke Malbano führt die Stange an.",
    );
    store.getState().setDisplay("det-rail", 0, "hanging_side");
    expect(reasonFor(store.getState().project, slot)).toBeUndefined();
    store.getState().setDisplay("det-rail", 0, "hanging_front");
    expect(reasonFor(store.getState().project, slot)).toBe(
      "Der Veloursjacke Malbano führt die Stange an.",
    );
    store.getState().placeProduct("det-rail", 0, "boss-suit-jacket");
    expect(reasonFor(store.getState().project, slot)).toBeUndefined();
  });
});

describe("the guideline", () => {
  it("starts with the active collection's example, stored as null", async () => {
    const { store } = await open();
    expect(store.getState().guideline).toBeNull();
  });

  it("is cut to the limit", async () => {
    const { store } = await open();
    store.getState().setGuideline("x".repeat(MAX_WALL_GUIDELINE_CHARS + 50));
    expect(store.getState().guideline).toHaveLength(MAX_WALL_GUIDELINE_CHARS);
  });

  it("survives a reload", async () => {
    const { world, store } = await open();
    store.getState().setGuideline("Nur Mäntel.");
    expect(world.newStore().getState().guideline).toBe("Nur Mäntel.");
  });

  it("survives «Neu beginnen» and the proposal goes with the project", async () => {
    const { store } = await open();
    store.getState().setGuideline("Nur Mäntel.");
    await store.getState().arrange();
    store.getState().startOver();
    expect(store.getState().guideline).toBe("Nur Mäntel.");
    expect(store.getState().project.proposal).toBeUndefined();
  });

  it("is the sample in a stored state that has none", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, { fixtures: [rail()] });
    persist(world, { step: 2, project });
    const state = world.newStore().getState();
    expect(state.guideline).toBeNull();
    expect(state.project.fixtures).toHaveLength(1);
    expect(state.step).toBe(2);
  });

  it.each([
    ["a number", 7],
    ["a text beyond the limit", "x".repeat(MAX_WALL_GUIDELINE_CHARS + 1)],
  ])(
    "is the sample when the stored one is %s, and the project stays",
    async (_name, stored) => {
      const world = createWorld();
      const project = await putGatedProject(world.images, {
        fixtures: [rail()],
      });
      world.storage.setItem(
        "wall-configurator",
        JSON.stringify({
          state: { step: 2, project, guideline: stored },
          version: 1,
        }),
      );
      const state = world.newStore().getState();
      expect(state.guideline).toBeNull();
      expect(state.project.fixtures).toHaveLength(1);
    },
  );

  it("keeps an empty guideline", async () => {
    const { world, store } = await open();
    store.getState().setGuideline("");
    expect(world.newStore().getState().guideline).toBe("");
  });
});

describe("a stored project", () => {
  it("with a broken proposal loads without it", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, { fixtures: [rail()] });
    world.storage.setItem(
      "wall-configurator",
      JSON.stringify({
        state: {
          step: 2,
          project: { ...project, proposal: { placements: 3 } },
        },
        version: 1,
      }),
    );
    const state = world.newStore().getState();
    expect(state.project.fixtures).toHaveLength(1);
    expect(state.project.proposal).toBeUndefined();
  });
});
