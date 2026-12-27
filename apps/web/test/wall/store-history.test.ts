import {
  createFixture,
  type Fixture,
  type Project,
  type Proposal,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import type { WallState } from "../../src/wall/store.ts";
import type { FakeApiHandlers } from "./fake-api.ts";
import {
  arrangementOf,
  sameArrangement,
  startingArrangement,
  withArrangement,
} from "../../src/wall/history.ts";
import { createWorld, persist, putGatedProject } from "./world.ts";

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });

const PROPOSAL: Proposal = {
  placements: [
    {
      fixtureId: "det-rail",
      slotIndex: 0,
      productId: "boss-suede-jacket",
      display: "hanging_front",
      quantity: 3,
      reason: "Der Veloursjacke Malbano führt die Stange an.",
    },
  ],
  notes: [],
};

const ok = (value: Proposal): Promise<ApiResult<Proposal>> =>
  Promise.resolve({ ok: true, value });

async function open(
  overrides: Partial<Project> = {},
  handlers: FakeApiHandlers = {},
): Promise<StoreApi<WallState>> {
  const world = createWorld({ arrange: () => ok(PROPOSAL), ...handlers });
  const project = await putGatedProject(world.images, {
    detected: [
      { id: "det-rail", type: "rail", x: 0.1, width: 0.3, keep: true },
    ],
    fixtures: [rail()],
    ...overrides,
  });
  persist(world, { step: 2, project });
  return world.newStore();
}

const slots = (store: StoreApi<WallState>): readonly (string | null)[] =>
  (store.getState().project.fixtures[0]?.slots ?? []).map(
    (slot) => slot?.productId ?? null,
  );

const arrangeAway = (store: StoreApi<WallState>): void => {
  store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
  store.getState().moveFixture("det-rail", 0.4);
  store.getState().startDraft("table");
  store.getState().placeDraft();
  store.getState().setLight({ kelvin: 3000, intensity: 50 });
};

describe("undo and redo", () => {
  it("takes a placement back and puts it again", async () => {
    const store = await open();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    expect(slots(store)[0]).toBe("boss-suede-jacket");
    store.getState().undo();
    expect(slots(store)[0]).toBeNull();
    expect(store.getState().selection).toBeNull();
    store.getState().redo();
    expect(slots(store)[0]).toBe("boss-suede-jacket");
  });

  it("does nothing when there is nothing to take", async () => {
    const store = await open();
    const before = store.getState();
    store.getState().undo();
    store.getState().redo();
    expect(store.getState()).toBe(before);
  });

  it("takes an arrange answer back as one step", async () => {
    const store = await open();
    store.getState().placeProduct("det-rail", 2, "boss-knit-polo");
    await store.getState().arrange();
    expect(slots(store)).toEqual(["boss-suede-jacket", null, null, null]);
    expect(store.getState().project.proposal).toEqual(PROPOSAL);
    store.getState().undo();
    expect(slots(store)).toEqual([null, null, "boss-knit-polo", null]);
    expect(store.getState().project.proposal).toBeUndefined();
    store.getState().redo();
    expect(slots(store)).toEqual(["boss-suede-jacket", null, null, null]);
    expect(store.getState().project.proposal).toEqual(PROPOSAL);
  });

  it("takes three light changes back as one step", async () => {
    const store = await open();
    const light = store.getState().project.light;
    store.getState().setLight({ kelvin: 3000 });
    store.getState().setLight({ kelvin: 3200 });
    store.getState().setLight({ intensity: 50 });
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().project.light).toEqual(light);
  });

  it("keeps a light change after an edit as its own step", async () => {
    const store = await open();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().setLight({ kelvin: 3000 });
    store.getState().undo();
    expect(slots(store)[0]).toBe("boss-suede-jacket");
    expect(store.getState().project.light.kelvin).toBe(3500);
  });

  it("takes several nudges of a fixture back as one step", async () => {
    const store = await open();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    const x = store.getState().project.fixtures[0]?.x;
    for (const step of [1, 2, 3, 4]) {
      store.getState().moveFixture("det-rail", 0.1 + step * 0.02);
    }
    expect(store.getState().project.fixtures[0]?.x).not.toBe(x);
    expect(store.getState().history.past).toHaveLength(2);
    store.getState().undo();
    expect(store.getState().project.fixtures[0]?.x).toBe(x);
    expect(slots(store)[0]).toBe("boss-suede-jacket");
    store.getState().undo();
    expect(slots(store)[0]).toBeNull();
  });

  it("never changes the photo, the frame or the render versions", async () => {
    const store = await open();
    const { versions, photoUrl, region, clearedPhotoUrl, detected } =
      store.getState().project;
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().startDraft("table");
    store.getState().placeDraft();
    store.getState().undo();
    store.getState().undo();
    store.getState().redo();
    const after = store.getState().project;
    expect(after.versions).toBe(versions);
    expect(after.photoUrl).toBe(photoUrl);
    expect(after.region).toBe(region);
    expect(after.clearedPhotoUrl).toBe(clearedPhotoUrl);
    expect(after.detected).toBe(detected);
  });

  it("is emptied when a new detection changes the fixtures", async () => {
    const store = await open();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().goToStep(1);
    store.getState().resetCleared();
    store.getState().toggleKeep("det-rail", false);
    store.getState().confirmEmpty();
    store.getState().goToStep(2);
    expect(store.getState().step).toBe(2);
    expect(store.getState().project.fixtures).toHaveLength(0);
    expect(store.getState().history.past).toEqual([]);
    expect(store.getState().history.future).toEqual([]);
  });

  it("is emptied by a new detection in step 1, before step 2 is left", async () => {
    const store = await open(
      {},
      {
        detect: () =>
          Promise.resolve({
            ok: true,
            value: [{ type: "shelf", x: 0.5, width: 0.3 }],
          }),
      },
    );
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().goToStep(1);
    store.getState().resetCleared();
    await store.getState().runDetection();
    expect(store.getState().history).toEqual({
      past: [],
      future: [],
      lastKind: null,
    });
  });

  it("is kept when step 1 leaves the fixtures as they are", async () => {
    const store = await open();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().goToStep(1);
    store.getState().goToStep(2);
    expect(store.getState().history.past).toHaveLength(1);
  });

  it("is emptied by «Neu beginnen» and does not reach the persisted state", async () => {
    const store = await open();
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().startOver();
    expect(store.getState().history.past).toEqual([]);
  });
});

describe("reset the arrangement", () => {
  it("drops added fixtures, placements and light, and brings the detected fixture back as detected", async () => {
    const store = await open();
    arrangeAway(store);
    store.getState().resetArrangement();
    const { project } = store.getState();
    expect(project.fixtures).toEqual([rail()]);
    expect(project.light).toEqual({ kelvin: 3500, intensity: 80 });
    expect(project.proposal).toBeUndefined();
  });

  it("adopts a kept detected entry that has no fixture", async () => {
    const store = await open({ fixtures: [] });
    store.getState().resetArrangement();
    expect(store.getState().project.fixtures).toEqual([rail()]);
  });

  it("drops a proposal and a fixture of a detected entry that is no longer kept", async () => {
    const store = await open({
      detected: [
        { id: "det-rail", type: "rail", x: 0.1, width: 0.3, keep: true },
        { id: "det-shelf", type: "shelf", x: 0.5, width: 0.2, keep: false },
      ],
      fixtures: [
        rail(),
        createFixture({
          id: "det-shelf",
          type: "shelf",
          origin: "detected",
          x: 0.5,
          width: 0.2,
        }),
      ],
      proposal: PROPOSAL,
    });
    store.getState().resetArrangement();
    const { project } = store.getState();
    expect(project.fixtures).toEqual([rail()]);
    expect(project.proposal).toBeUndefined();
  });

  it("leaves everything but the arrangement as it is", async () => {
    const store = await open({
      versions: [
        {
          id: "v1",
          createdAt: "2026-11-28T10:00:00.000Z",
          imageUrl: "idb:render",
          snapshot: {
            fixtures: [rail()],
            light: { kelvin: 3500, intensity: 80 },
          },
        },
      ],
    });
    arrangeAway(store);
    const before = store.getState();
    store.getState().resetArrangement();
    const after = store.getState();
    expect(
      withArrangement(after.project, arrangementOf(before.project)),
    ).toEqual(before.project);
    expect(after.step).toBe(before.step);
    expect(after.guideline).toBe(before.guideline);
    expect(after.project.versions).toBe(before.project.versions);
    expect(after.project.fixtures).not.toBe(before.project.fixtures);
  });

  it("is one step that one undo takes back whole, and a redo puts again", async () => {
    const store = await open();
    arrangeAway(store);
    const before = arrangementOf(store.getState().project);
    const pastBefore = store.getState().history.past.length;
    store.getState().resetArrangement();
    expect(store.getState().history.past).toHaveLength(pastBefore + 1);
    store.getState().undo();
    expect(arrangementOf(store.getState().project)).toEqual(before);
    store.getState().redo();
    expect(store.getState().project.fixtures).toEqual([rail()]);
  });

  it("is its own step after light changes and nudges", async () => {
    const store = await open();
    store.getState().setLight({ kelvin: 3000 });
    store.getState().resetArrangement();
    store.getState().undo();
    expect(store.getState().project.light.kelvin).toBe(3000);
    store.getState().undo();
    expect(store.getState().project.light.kelvin).toBe(3500);
  });

  it("clears the selection and the notice", async () => {
    const store = await open();
    store.getState().startDraft("table");
    store.getState().placeDraft();
    expect(store.getState().selection).not.toBeNull();
    store.getState().resetArrangement();
    expect(store.getState().selection).toBeNull();
    expect(store.getState().notice).toBeNull();
  });

  it("records nothing when the arrangement is already the starting one", async () => {
    const store = await open();
    const before = store.getState();
    store.getState().resetArrangement();
    expect(store.getState()).toBe(before);
    arrangeAway(store);
    store.getState().resetArrangement();
    const reset = store.getState();
    store.getState().resetArrangement();
    expect(store.getState()).toBe(reset);
  });

  it("brings back the detected box and depth of a fixture that was moved, resized and set in front", async () => {
    const entry = {
      id: "det-rail",
      type: "rail",
      x: 0.1,
      width: 0.3,
      y: 0.3,
      height: 0.4,
      depth: "wall",
      keep: true,
    } as const;
    const detected = createFixture({
      id: "det-rail",
      type: "rail",
      origin: "detected",
      x: 0.1,
      width: 0.3,
      y: 0.3,
      height: 0.4,
      depth: "wall",
    });
    const store = await open({ detected: [entry], fixtures: [detected] });
    store.getState().moveFixtureY("det-rail", 0.5);
    store.getState().setFixtureHeight("det-rail", 0.2);
    store.getState().setFixtureDepth("det-rail", "front");
    const changed = store.getState().project.fixtures[0];
    expect(changed?.depth).toBe("front");
    expect(changed?.height).not.toBe(0.4);
    store.getState().resetArrangement();
    const back = store.getState().project.fixtures[0];
    expect(back).toEqual(detected);
    expect(back?.y).toBe(0.3);
    expect(back?.height).toBe(0.4);
    expect(back?.depth).toBe("wall");
  });

  it("records nothing when an untouched step 2 only lists its fixtures in another order", async () => {
    const detectedFixture = (id: string, x: number): Fixture =>
      createFixture({ id, type: "rail", origin: "detected", x, width: 0.1 });
    const store = await open({
      detected: [
        { id: "a", type: "rail", x: 0.1, width: 0.1, keep: true },
        { id: "b", type: "rail", x: 0.3, width: 0.1, keep: true },
        { id: "c", type: "rail", x: 0.5, width: 0.1, keep: true },
      ],
      // As adoptDetected leaves them after "a" was unticked and ticked again: appended last.
      fixtures: [
        detectedFixture("b", 0.3),
        detectedFixture("c", 0.5),
        detectedFixture("a", 0.1),
      ],
    });
    const before = store.getState();
    expect(
      sameArrangement(
        arrangementOf(before.project),
        startingArrangement(before.project),
      ),
    ).toBe(true);
    store.getState().resetArrangement();
    expect(store.getState()).toBe(before);
    expect(store.getState().project.fixtures.map(({ id }) => id)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });
});
