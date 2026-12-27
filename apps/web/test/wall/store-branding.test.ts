import {
  MAX_VERSIONS,
  createFixture,
  type Fixture,
  type Project,
  type RenderCheck,
  type RenderVersion,
  type Sign,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it, vi } from "vitest";
import { projectKeys } from "../../src/wall/images/project-keys.ts";
import type { WallState } from "../../src/wall/store.ts";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred, pngBlob, type FakeApiHandlers } from "./fake-api.ts";
import { BRANDED } from "./fake-brand.ts";
import {
  createWorld,
  persist,
  placedRail,
  putGatedProject,
  type World,
} from "./world.ts";
import { TEST_COLLECTION_ID } from "./test-collection.ts";

const SIGN: Sign = { x: 0.532, y: 0.272, size: 0.052, shown: true };

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

type Setup = { readonly world: World; readonly store: StoreApi<WallState> };

/** A store on step 2 with a detected rail. */
async function openStep2(
  overrides: Partial<Project> = {},
  handlers: FakeApiHandlers = {},
): Promise<Setup> {
  const world = createWorld(handlers);
  const project = await putGatedProject(world.images, {
    detected: [
      { id: "det-rail", type: "rail", x: 0.1, width: 0.3, keep: true },
    ],
    fixtures: [rail()],
    ...overrides,
  });
  persist(world, { step: 2, project });
  return { world, store: world.newStore() };
}

/** A store on step 3 with a placed product, so that a render is a stocked one. */
async function openStep3(
  overrides: Partial<Project> = {},
  handlers: FakeApiHandlers = {},
): Promise<Setup> {
  const world = createWorld(handlers);
  const project = await putGatedProject(world.images, {
    fixtures: [placedRail()],
    ...overrides,
  });
  persist(world, { step: 3, project });
  world.brand.mark();
  return { world, store: world.newStore() };
}

const textOf = async (world: World, key: string | undefined): Promise<string> =>
  (await world.images.get(key ?? ""))?.text() ?? "(missing)";

const newest = (store: StoreApi<WallState>): RenderVersion => {
  const [version] = store.getState().project.versions;
  if (version === undefined) {
    throw new Error("no version");
  }
  return version;
};

describe("setSign", () => {
  it("writes the sign as one undo step, and undoing the first one leaves no sign", async () => {
    const { store } = await openStep2();
    expect(store.getState().project.sign).toBeUndefined();
    store.getState().setSign(SIGN);
    expect(store.getState().project.sign).toEqual(SIGN);
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().setSign({ ...SIGN, x: 0.4 });
    expect(store.getState().history.past).toHaveLength(2);
    store.getState().undo();
    expect(store.getState().project.sign).toEqual(SIGN);
    store.getState().undo();
    expect(store.getState().project.sign).toBeUndefined();
    store.getState().redo();
    expect(store.getState().project.sign).toEqual(SIGN);
  });

  it("takes two nudges as one step, and keeps a move before them as its own", async () => {
    const { store } = await openStep2({ sign: SIGN });
    store.getState().setSign({ ...SIGN, x: 0.45 });
    store.getState().setSign({ ...SIGN, x: 0.46 }, "nudge");
    store.getState().setSign({ ...SIGN, x: 0.47 }, "nudge");
    expect(store.getState().history.past).toHaveLength(2);
    store.getState().undo();
    expect(store.getState().project.sign?.x).toBe(0.45);
    store.getState().undo();
    expect(store.getState().project.sign?.x).toBe(SIGN.x);
  });

  it("is no edit when the sign comes back as it is: nothing is recorded and the redo line stays", async () => {
    const { store } = await openStep2({ sign: SIGN });
    const before = store.getState();
    store.getState().setSign({ ...SIGN });
    store.getState().setSign({ ...SIGN }, "nudge");
    expect(store.getState().project).toBe(before.project);
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().history.future).toHaveLength(0);

    store.getState().setSign({ ...SIGN, x: 0.1 });
    store.getState().setSign({ ...SIGN, x: 0.2 });
    store.getState().undo();
    store.getState().undo();
    expect(store.getState().history.future).toHaveLength(2);
    store.getState().setSign({ ...SIGN });
    expect(store.getState().history.future).toHaveLength(2);
    expect(store.getState().history.past).toHaveLength(0);
  });

  it("leaves the step before it alone when it is no edit", async () => {
    const { store } = await openStep2({ sign: SIGN });
    store.getState().setLight({ kelvin: 3000 });
    const light = store.getState().project.light;
    store.getState().setSign({ ...SIGN });
    store.getState().undo();
    expect(store.getState().project.light).not.toEqual(light);
    expect(store.getState().project.sign).toEqual(SIGN);
  });

  it("is refused while the AI stocks the wall", async () => {
    const answer =
      deferred<ApiResult<{ placements: never[]; notes: never[] }>>();
    const { store } = await openStep2(
      { sign: SIGN },
      { arrange: () => answer.promise },
    );
    const running = store.getState().arrange();
    expect(store.getState().arrangeActivity.status).toBe("running");
    store.getState().setSign({ ...SIGN, x: 0.1 });
    store.getState().setSign({ ...SIGN, shown: false });
    expect(store.getState().project.sign).toEqual(SIGN);
    expect(store.getState().history.past).toHaveLength(0);
    answer.resolve({ ok: true, value: { placements: [], notes: [] } });
    await running;
  });

  it("is kept by «Aufbau zurücksetzen» and by a change of brand, and undone with the brand", async () => {
    const { store } = await openStep2({ sign: SIGN });
    store.getState().placeProduct("det-rail", 0, "boss-suede-jacket");
    store.getState().setSign({ ...SIGN, x: 0.3 });
    store.getState().resetArrangement();
    // The reset takes the stocking back and leaves the sign where it stands now.
    expect(store.getState().project.sign).toEqual({ ...SIGN, x: 0.3 });
    expect(store.getState().project.fixtures[0]?.slots[0]).toBeNull();
    store.getState().chooseCollection("ralphlauren");
    expect(store.getState().project.collectionId).toBe("ralphlauren");
    expect(store.getState().project.sign).toEqual({ ...SIGN, x: 0.3 });
    store.getState().undo();
    expect(store.getState().project.collectionId).toBe(TEST_COLLECTION_ID);
    expect(store.getState().project.sign).toEqual({ ...SIGN, x: 0.3 });
  });
});

describe("projectKeys", () => {
  it("holds a version's plain picture next to its image and clip", () => {
    const version: RenderVersion = {
      id: "v",
      createdAt: "2026-12-01T10:00:00.000Z",
      imageUrl: "idb:branded",
      plainUrl: "idb:plain",
      videoUrl: "idb:clip",
      snapshot: { fixtures: [], light: { kelvin: 3500, intensity: 80 } },
    };
    const project: Project = {
      id: "p",
      photoUrl: "idb:photo",
      region: null,
      detected: [],
      clearedPhotoUrl: "idb:cleared",
      removeUnlisted: false,
      fixtures: [],
      light: { kelvin: 3500, intensity: 80 },
      versions: [version],
    };
    expect(projectKeys(project)).toEqual([
      "idb:photo",
      "idb:cleared",
      "idb:branded",
      "idb:plain",
      "idb:clip",
    ]);
  });
});

describe("render with a sign", () => {
  it("stores the branded picture as the image and the route's answer as the plain one, and notes what was set in", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    const before = world.images.keys().length;
    const { project } = store.getState();
    await store.getState().render();
    const version = newest(store);
    expect(world.images.keys()).toHaveLength(before + 2);
    expect(await textOf(world, version.imageUrl)).toBe(BRANDED);
    expect(await textOf(world, version.plainUrl)).toBe("render");
    expect(version.snapshot.sign).toEqual({
      collectionId: "boss",
      x: 0.532,
      y: 0.272,
      size: 0.052,
    });
    expect("shown" in (version.snapshot.sign ?? {})).toBe(false);
    expect(world.brand.calls).toHaveLength(1);
    expect(await world.brand.calls[0]?.picture.text()).toBe("render");
    expect(world.brand.calls[0]?.region).toEqual(project.region);
    expect(store.getState().renderActivity.status).toBe("idle");
  });

  it("sets in the chosen brand's wordmark", async () => {
    const { world, store } = await openStep3({
      sign: SIGN,
      collectionId: "maxmara",
    });
    await store.getState().render();
    expect(world.brand.calls[0]?.sign.collectionId).toBe("maxmara");
    expect(newest(store).snapshot.sign?.collectionId).toBe("maxmara");
  });

  it("stores one picture and no new fields without a sign, or with a hidden one", async () => {
    for (const sign of [undefined, { ...SIGN, shown: false }]) {
      const { world, store } = await openStep3(
        sign === undefined ? {} : { sign },
      );
      const before = world.images.keys().length;
      await store.getState().render();
      const version = newest(store);
      expect(world.images.keys()).toHaveLength(before + 1);
      expect(await textOf(world, version.imageUrl)).toBe("render");
      expect(version.plainUrl).toBeUndefined();
      expect("plainUrl" in version).toBe(false);
      expect("sign" in version.snapshot).toBe(false);
      expect(world.brand.calls).toHaveLength(0);
    }
  });

  it("stores a plain version when the wordmark cannot be set in", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    world.brand.failNext();
    const before = world.images.keys().length;
    await store.getState().render();
    const version = newest(store);
    expect(world.brand.calls).toHaveLength(1);
    expect(world.images.keys()).toHaveLength(before + 1);
    expect(await textOf(world, version.imageUrl)).toBe("render");
    expect("plainUrl" in version).toBe(false);
    expect("sign" in version.snapshot).toBe(false);
    expect(store.getState().renderActivity.status).toBe("idle");
  });

  it("sets in the sign as it was when the run started, whatever happens to the live one", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const { world, store } = await openStep3(
      { sign: SIGN },
      { render: () => answer.promise },
    );
    const running = store.getState().render();
    await tick();
    store.getState().setSign({ ...SIGN, x: 0.2, y: 0.4, size: 0.1 });
    store.getState().chooseCollection("akris");
    answer.resolve({ ok: true, value: pngBlob("render") });
    await running;
    const expected = {
      collectionId: "boss",
      x: SIGN.x,
      y: SIGN.y,
      size: SIGN.size,
    };
    expect(world.brand.calls[0]?.sign).toEqual(expected);
    expect(newest(store).snapshot.sign).toEqual(expected);
  });

  it("fails with a storage error and keeps no blob when the plain picture cannot be stored", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    const before = world.images.keys();
    // The branded picture goes first, the plain one second.
    world.images.failNextPut(1);
    await store.getState().render();
    expect(store.getState().renderActivity).toEqual({
      status: "failed",
      code: "storage",
    });
    expect(store.getState().project.versions).toHaveLength(0);
    expect(world.images.keys()).toEqual(before);
  });

  it("fails with a storage error when the branded picture cannot be stored", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    const before = world.images.keys();
    world.images.failNextPut();
    await store.getState().render();
    expect(store.getState().renderActivity).toEqual({
      status: "failed",
      code: "storage",
    });
    expect(world.images.keys()).toEqual(before);
  });

  it("leaves no blob when the run is cancelled while the wordmark is set in", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    const before = world.images.keys();
    const release = world.brand.holdNext();
    const running = store.getState().render();
    await vi.waitFor(() => {
      expect(world.brand.calls).toHaveLength(1);
    });
    store.getState().cancelRender();
    release();
    await running;
    expect(world.images.keys()).toEqual(before);
    expect(store.getState().project.versions).toHaveLength(0);
    expect(store.getState().renderActivity.status).toBe("idle");
  });

  it("removes both blobs when the run is cancelled while the plain one is stored", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    const before = world.images.keys();
    const put = world.images.put.bind(world.images);
    let puts = 0;
    vi.spyOn(world.images, "put").mockImplementation(async (blob) => {
      const key = await put(blob);
      puts += 1;
      if (puts === 2) {
        store.getState().cancelRender();
      }
      return key;
    });
    await store.getState().render();
    expect(puts).toBe(2);
    expect(world.images.keys()).toEqual(before);
    expect(store.getState().project.versions).toHaveLength(0);
  });

  it("stays idle and leaves no blob when the run is cancelled while the plain picture fails to store", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    const before = world.images.keys();
    const put = world.images.put.bind(world.images);
    let puts = 0;
    vi.spyOn(world.images, "put").mockImplementation(async (blob) => {
      puts += 1;
      if (puts === 2) {
        store.getState().cancelRender();
        throw new Error("quota");
      }
      return put(blob);
    });
    await store.getState().render();
    expect(puts).toBe(2);
    expect(store.getState().renderActivity.status).toBe("idle");
    expect(world.images.keys()).toEqual(before);
    expect(store.getState().project.versions).toHaveLength(0);
  });

  it("drops both pictures of a version that falls off the list", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    await store.getState().render();
    await tick();
    const first = newest(store);
    for (let i = 1; i < MAX_VERSIONS; i += 1) {
      await store.getState().render();
      await tick();
    }
    expect(store.getState().project.versions).toHaveLength(MAX_VERSIONS);
    expect(world.images.keys()).toContain(first.plainUrl);
    await store.getState().render();
    await tick();
    expect(store.getState().project.versions.map(({ id }) => id)).not.toContain(
      first.id,
    );
    expect(world.images.keys()).not.toContain(first.imageUrl);
    expect(world.images.keys()).not.toContain(first.plainUrl);
    expect(world.images.keys()).toEqual(
      expect.arrayContaining(projectKeys(store.getState().project)),
    );
    expect(world.images.keys()).toHaveLength(
      projectKeys(store.getState().project).length,
    );
  });
});

describe("the readers of a branded version", () => {
  it("checks the plain picture, and films the branded one", async () => {
    const { world, store } = await openStep3({ sign: SIGN });
    await store.getState().render();
    await tick();
    expect(world.api.checkCalls).toHaveLength(1);
    expect(await world.api.checkCalls[0]?.picture.text()).toBe("render");
    await store.getState().makeVideo(newest(store).id);
    expect(await world.api.videoCalls[0]?.image.text()).toBe(BRANDED);
  });

  it("checks the plain picture of a version rendered before", async () => {
    const world = createWorld();
    const version: RenderVersion = {
      id: "v1",
      createdAt: "2026-12-01T10:00:00.000Z",
      imageUrl: await world.images.put(pngBlob("branded-old")),
      plainUrl: await world.images.put(pngBlob("plain-old")),
      snapshot: {
        fixtures: [placedRail()],
        light: { kelvin: 3500, intensity: 80 },
      },
    };
    const project = await putGatedProject(world.images, {
      fixtures: [placedRail()],
      versions: [version],
    });
    persist(world, { step: 3, project });
    const store = world.newStore();
    await store.getState().checkVersion("v1");
    expect(await world.api.checkCalls[0]?.picture.text()).toBe("plain-old");
  });

  it("makes the plain picture the photo on «Übernehmen», and removes both pictures", async () => {
    const world = createWorld();
    const added = createFixture({
      id: "new-rail",
      type: "rail",
      origin: "added",
      x: 0.12,
      width: 0.28,
      depth: "front",
    });
    const version: RenderVersion = {
      id: "v1",
      createdAt: "2026-12-01T10:00:00.000Z",
      imageUrl: await world.images.put(pngBlob("branded-setup")),
      plainUrl: await world.images.put(pngBlob("plain-setup")),
      snapshot: {
        fixtures: [added],
        light: { kelvin: 3500, intensity: 80 },
        sign: { collectionId: "boss", x: 0.5, y: 0.3, size: 0.05 },
      },
    };
    const project = await putGatedProject(world.images, {
      fixtures: [added],
      sign: SIGN,
      versions: [version],
    });
    persist(world, { step: 3, project });
    const store = world.newStore();
    await store.getState().adoptSetup("v1");
    const adopted = store.getState().project;
    expect(adopted.versions).toEqual([]);
    expect(await textOf(world, adopted.photoUrl ?? undefined)).toBe(
      "plain-setup",
    );
    expect(world.images.keys()).toEqual([adopted.photoUrl]);
  });
});

describe("a corrected render", () => {
  const CHECK: RenderCheck = {
    verdict: "major",
    findings: [
      {
        kind: "misplaced_piece",
        severity: "major",
        text: "Abweichung",
        fix: "Hang the coat on the rail.",
      },
    ],
  };
  const SET_IN = {
    collectionId: "boss",
    x: 0.3,
    y: 0.25,
    size: 0.04,
  } as const;

  async function openCorrectable(
    live: Partial<Project>,
    snapshotSign: typeof SET_IN | undefined,
  ): Promise<Setup> {
    const world = createWorld();
    const version: RenderVersion = {
      id: "v1",
      createdAt: "2026-12-01T10:00:00.000Z",
      imageUrl: await world.images.put(pngBlob("branded-v1")),
      plainUrl: await world.images.put(pngBlob("plain-v1")),
      check: CHECK,
      snapshot: {
        fixtures: [placedRail()],
        light: { kelvin: 3500, intensity: 80 },
        ...(snapshotSign === undefined ? {} : { sign: snapshotSign }),
      },
    };
    const project = await putGatedProject(world.images, {
      fixtures: [placedRail()],
      versions: [version],
      ...live,
    });
    persist(world, { step: 3, project });
    world.brand.mark();
    return { world, store: world.newStore() };
  }

  it("sets in the sign of the version it corrects, after the live sign moved and the brand changed", async () => {
    const { world, store } = await openCorrectable(
      {
        sign: { x: 0.8, y: 0.5, size: 0.1, shown: true },
        collectionId: "akris",
      },
      SET_IN,
    );
    await store.getState().render({ correct: "v1" });
    expect(world.brand.calls).toHaveLength(1);
    expect(world.brand.calls[0]?.sign).toEqual(SET_IN);
    const corrected = newest(store);
    expect(corrected.corrected).toBe(true);
    expect(corrected.snapshot.sign).toEqual(SET_IN);
    expect(await textOf(world, corrected.plainUrl)).toBe("render");
  });

  it("sends the collection of the version's sign with a corrected render, the project's when it has none", async () => {
    const withSign = await openCorrectable({ collectionId: "akris" }, SET_IN);
    await withSign.store.getState().render({ correct: "v1" });
    expect(withSign.world.api.renderCalls[0]?.collection).toBe("boss");
    const plain = await openCorrectable({ collectionId: "akris" }, undefined);
    await plain.store.getState().render({ correct: "v1" });
    expect(plain.world.api.renderCalls[0]?.collection).toBe("akris");
  });

  it("sets in none when the corrected version had none, whatever the live sign is", async () => {
    const { world, store } = await openCorrectable(
      { sign: { ...SIGN, shown: true } },
      undefined,
    );
    await store.getState().render({ correct: "v1" });
    expect(world.brand.calls).toHaveLength(0);
    const corrected = newest(store);
    expect(corrected.corrected).toBe(true);
    expect("plainUrl" in corrected).toBe(false);
    expect("sign" in corrected.snapshot).toBe(false);
    expect(await textOf(world, corrected.imageUrl)).toBe("render");
  });
});
