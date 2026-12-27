import {
  createFixture,
  type Arrangement,
  type Fixture,
  type Project,
  type RenderVersion,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it } from "vitest";
import { MAX_RENDER_NOTE_CHARS } from "../../src/wall/store-types.ts";
import type { WallState } from "../../src/wall/store.ts";
import { createWallStore } from "../../src/wall/store.ts";
import { deferred, pngBlob } from "./fake-api.ts";
import {
  createWorld,
  persist,
  placedRail,
  putGatedProject,
  type World,
} from "./world.ts";

const addedRail = (): Fixture =>
  createFixture({
    id: "new-rail",
    type: "rail",
    origin: "added",
    x: 0.12,
    width: 0.28,
    depth: "front",
  });

const detectedRail = (): Fixture =>
  createFixture({
    id: "photo-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });

type Setup = { readonly world: World; readonly store: StoreApi<WallState> };

async function openStep3(
  overrides: Partial<Project> = {},
  step: 2 | 3 = 3,
  arrangement: Arrangement = [],
): Promise<Setup> {
  const world = createWorld({}, arrangement);
  const project = await putGatedProject(world.images, overrides);
  persist(world, { step, project });
  return { world, store: world.newStore() };
}

/** A version of the given fixtures; its image, and a clip, are in the store. */
async function version(
  world: World,
  fixtures: readonly Fixture[],
): Promise<RenderVersion> {
  return {
    id: "v1",
    createdAt: "2026-11-29T10:00:00.000Z",
    imageUrl: await world.images.put(pngBlob("setup-render")),
    videoUrl: await world.images.put(pngBlob("clip")),
    snapshot: {
      fixtures: [...fixtures],
      light: { kelvin: 3500, intensity: 80 },
    },
  };
}

describe("rendering the setup", () => {
  it("sends setup: true, the arrangement and no refs for added fixtures without a placement", async () => {
    const arrangement: Arrangement = [
      { type: "rail", origin: "detected", pieces: [] },
      { type: "rail", origin: "added", pieces: [] },
    ];
    const { world, store } = await openStep3(
      { fixtures: [addedRail()] },
      3,
      arrangement,
    );
    await store.getState().render();
    const [call] = world.api.renderCalls;
    expect(world.api.renderCalls).toHaveLength(1);
    expect(call?.setup).toBe(true);
    expect(call?.arrangement).toEqual(arrangement);
    expect(call?.refs).toEqual([]);
    expect(call).not.toHaveProperty("note");
    expect(store.getState().project.versions).toHaveLength(1);
  });

  it("does not check a setup render, which has no plan", async () => {
    const { world, store } = await openStep3({ fixtures: [addedRail()] });
    await store.getState().render();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(world.api.checkCalls).toHaveLength(0);
  });

  it("renders nothing with only detected fixtures", async () => {
    const { world, store } = await openStep3({ fixtures: [detectedRail()] });
    await store.getState().render();
    expect(world.api.renderCalls).toHaveLength(0);
  });

  it("is a stocked render, without setup, once a product is placed", async () => {
    const { world, store } = await openStep3({
      fixtures: [addedRail(), placedRail()],
    });
    await store.getState().render();
    const [call] = world.api.renderCalls;
    expect(call?.setup).toBeUndefined();
    expect(call?.arrangement).toEqual([]);
  });
});

describe("the render hint", () => {
  it("is cut to the limit and starts empty", async () => {
    const { store } = await openStep3();
    expect(store.getState().renderNote).toBe("");
    store.getState().setRenderNote("x".repeat(MAX_RENDER_NOTE_CHARS + 20));
    expect(store.getState().renderNote).toHaveLength(MAX_RENDER_NOTE_CHARS);
  });

  it("goes with a setup render and a stocked one, trimmed, and stays when the render is done", async () => {
    for (const fixtures of [[addedRail()], [placedRail()]]) {
      const { world, store } = await openStep3({ fixtures });
      store.getState().setRenderNote("  rotate the rail  ");
      await store.getState().render();
      expect(world.api.renderCalls[0]?.note).toBe("rotate the rail");
      expect(store.getState().renderNote).toBe("  rotate the rail  ");
    }
  });

  it("sends no note for a blank hint", async () => {
    const { world, store } = await openStep3({ fixtures: [placedRail()] });
    store.getState().setRenderNote("   ");
    await store.getState().render();
    expect(world.api.renderCalls[0]).not.toHaveProperty("note");
  });

  it("is not persisted", async () => {
    const { world, store } = await openStep3({ fixtures: [addedRail()] });
    store.getState().setRenderNote("a hint");
    store.getState().setLight({ kelvin: 4000 });
    expect(
      JSON.stringify(world.storage.getItem("wall-configurator")),
    ).not.toContain("a hint");
    expect(world.newStore().getState().renderNote).toBe("");
  });
});

describe("adoptSetup", () => {
  async function adoptable(extra: Partial<Project> = {}): Promise<Setup> {
    const world = createWorld();
    const fixtures = [addedRail()];
    const shown = await version(world, fixtures);
    const project = await putGatedProject(world.images, {
      fixtures,
      versions: [shown],
      ...extra,
    });
    persist(world, { step: 3, project });
    return { world, store: world.newStore() };
  }

  it("copies the image under a new key, makes it the photo and removes the old keys", async () => {
    const { world, store } = await adoptable();
    const before = store.getState().project;
    const oldKeys = [
      before.photoUrl,
      before.clearedPhotoUrl,
      before.versions[0]?.imageUrl,
      before.versions[0]?.videoUrl,
    ] as string[];
    store.getState().setRenderNote("a hint");
    await store.getState().adoptSetup("v1");
    const { project } = store.getState();
    expect(project.photoUrl).not.toBeNull();
    expect(oldKeys).not.toContain(project.photoUrl);
    expect(project.clearedPhotoUrl).toBe(project.photoUrl);
    expect(await (await world.images.get(project.photoUrl ?? ""))?.text()).toBe(
      "setup-render",
    );
    for (const key of oldKeys) {
      expect(await world.images.get(key)).toBeUndefined();
    }
    expect(world.images.keys()).toEqual([project.photoUrl]);
    expect(project.versions).toEqual([]);
    expect(store.getState().renderNote).toBe("");
  });

  it("goes to step 2 with the fixtures as part of the photo, kept and detected", async () => {
    const { store } = await adoptable();
    store.getState().select({ fixtureId: "new-rail", slotIndex: 0 });
    await store.getState().adoptSetup("v1");
    const state = store.getState();
    expect(state.step).toBe(2);
    expect(state.selection).toBeNull();
    expect(state.history.past).toEqual([]);
    expect(state.shownVersionId).toBeNull();
    expect(state.project.fixtures.map((f) => f.origin)).toEqual(["detected"]);
    expect(state.project.detected).toEqual([
      expect.objectContaining({ id: "new-rail", keep: true }),
    ]);
  });

  it("leaves the project alone for a version that carries products or does not exist", async () => {
    const world = createWorld();
    const stocked = await version(world, [placedRail()]);
    const project = await putGatedProject(world.images, {
      fixtures: [placedRail()],
      versions: [stocked],
    });
    persist(world, { step: 3, project });
    const store = world.newStore();
    await store.getState().adoptSetup("v1");
    await store.getState().adoptSetup("nope");
    expect(store.getState().project).toEqual(project);
    expect(store.getState().step).toBe(3);
  });

  it("fails with a storage error and changes nothing when the image is gone", async () => {
    const { world, store } = await adoptable();
    const before = store.getState().project;
    await world.images.remove(before.versions[0]?.imageUrl ?? "");
    await store.getState().adoptSetup("v1");
    expect(store.getState().project).toEqual(before);
    expect(store.getState().renderActivity).toEqual({
      status: "failed",
      code: "storage",
    });
  });

  it("changes nothing when the copy cannot be stored", async () => {
    const { world, store } = await adoptable();
    const before = store.getState().project;
    world.images.failNextPut();
    await store.getState().adoptSetup("v1");
    expect(store.getState().project).toEqual(before);
    expect(store.getState().step).toBe(3);
  });

  /** A store whose image `put` waits until the test releases it, and then stores or rejects. */
  function holdingPut(world: World) {
    const hold = deferred<boolean>();
    const started = deferred<undefined>();
    let counter = 0;
    const store = createWallStore({
      storage: () => world.storage,
      newId: () => {
        counter += 1;
        return `held-${String(counter)}`;
      },
      api: world.api,
      images: {
        ...world.images,
        put: async (blob) => {
          started.resolve(undefined);
          if (await hold.promise) {
            return world.images.put(blob);
          }
          throw new Error("quota");
        },
      },
      prepareRender: world.prepare.prepare,
      brandPicture: ({ picture }) => Promise.resolve(picture),
      detectDelayMs: 0,
    });
    return { store, started: started.promise, release: hold.resolve };
  }

  it("keeps no copy and adopts once when «Übernehmen» is hit twice", async () => {
    const { world } = await adoptable();
    const { store, started, release } = holdingPut(world);
    const first = store.getState().adoptSetup("v1");
    const second = store.getState().adoptSetup("v1");
    await started;
    release(true);
    await Promise.all([first, second]);
    const { project, step } = store.getState();
    expect(step).toBe(2);
    expect(project.versions).toEqual([]);
    expect(world.images.keys()).toEqual([project.photoUrl]);
  });

  it("removes the copy when the project was replaced while it was made", async () => {
    const { world } = await adoptable();
    const { store, started, release } = holdingPut(world);
    const adopting = store.getState().adoptSetup("v1");
    await started;
    store.getState().startOver();
    release(true);
    await adopting;
    await new Promise((done) => setTimeout(done, 0));
    const { project, step } = store.getState();
    expect(step).toBe(1);
    expect(project.photoUrl).toBeNull();
    expect(world.images.keys()).toEqual([]);
  });

  it("does nothing while a render is running", async () => {
    const release = deferred<{ ok: true; value: Blob }>();
    const world = createWorld({ render: () => release.promise });
    const fixtures = [addedRail()];
    const shown = await version(world, fixtures);
    const project = await putGatedProject(world.images, {
      fixtures,
      versions: [shown],
    });
    persist(world, { step: 3, project });
    const store = world.newStore();
    const rendering = store.getState().render();
    expect(store.getState().renderActivity.status).toBe("running");
    const keys = world.images.keys();
    const before = store.getState().project;
    await store.getState().adoptSetup("v1");
    expect(store.getState().project).toEqual(before);
    expect(store.getState().step).toBe(3);
    expect(world.images.keys()).toEqual(keys);
    release.resolve({ ok: true, value: pngBlob("render") });
    await rendering;
  });

  it("keeps a render that started during a failing copy running", async () => {
    const release = deferred<{ ok: true; value: Blob }>();
    const world = createWorld({ render: () => release.promise });
    const fixtures = [addedRail()];
    const shown = await version(world, fixtures);
    const project = await putGatedProject(world.images, {
      fixtures,
      versions: [shown],
    });
    persist(world, { step: 3, project });
    const { store, started, release: releasePut } = holdingPut(world);
    const adopting = store.getState().adoptSetup("v1");
    await started;
    const rendering = store.getState().render();
    expect(store.getState().renderActivity.status).toBe("running");
    releasePut(false);
    await adopting;
    expect(store.getState().renderActivity.status).toBe("running");
    expect(store.getState().step).toBe(3);
    release.resolve({ ok: true, value: pngBlob("render") });
    await rendering;
  });
});
