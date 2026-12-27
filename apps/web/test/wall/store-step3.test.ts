import {
  CollectionIdSchema,
  DEFAULT_COLLECTION_ID,
  MAX_VERSIONS,
  type Arrangement,
  type Fixture,
  type FixtureType,
  type Project,
  type RenderVersion,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it } from "vitest";
import type { WallState } from "../../src/wall/store.ts";
import {
  deferred,
  mp4Blob,
  pngBlob,
  type FakeApiHandlers,
} from "./fake-api.ts";
import type { MemoryImages } from "./memory-images.ts";
import { TEST_COLLECTION_ID } from "./test-collection.ts";
import {
  createWorld,
  persist,
  placedRail,
  putGatedProject,
  type World,
} from "./world.ts";

type Setup = {
  readonly world: World;
  readonly store: StoreApi<WallState>;
};

/** A version whose image is in the store. */
async function storedVersion(
  images: MemoryImages,
  id: string,
): Promise<RenderVersion> {
  return {
    id,
    createdAt: "2026-11-25T10:00:00.000Z",
    imageUrl: await images.put(pngBlob(`render-${id}`)),
    snapshot: { fixtures: [], light: { kelvin: 3500, intensity: 80 } },
  };
}

/** A store on step 3: a placed product, the cleared photo, and `versionIds` rendered before. */
async function openStep3(
  handlers: FakeApiHandlers = {},
  overrides: Partial<Project> = {},
  versionIds: readonly string[] = [],
  arrangement: Arrangement = [],
): Promise<Setup> {
  const world = createWorld(handlers, arrangement);
  const versions: RenderVersion[] = [];
  for (const id of versionIds) {
    versions.push(await storedVersion(world.images, id));
  }
  const project = await putGatedProject(world.images, {
    fixtures: [placedRail()],
    versions,
    ...overrides,
  });
  persist(world, { step: 3, project });
  return { world, store: world.newStore() };
}

const versionIds = (store: StoreApi<WallState>): string[] =>
  store.getState().project.versions.map((version) => version.id);

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe("render", () => {
  it("sends the cleared photo, the sketch, the region, the light and the refs, and keeps the result as the newest version", async () => {
    const { world, store } = await openStep3();
    const { project } = store.getState();
    await store.getState().render();
    const [call] = world.api.renderCalls;
    expect(world.api.renderCalls).toHaveLength(1);
    expect(await call?.photo.text()).toBe("cleared");
    expect(await call?.sketch.text()).toBe("sketch");
    expect(call?.region).toEqual(project.region);
    expect(call?.light).toEqual(project.light);
    expect(call?.refs).toEqual([]);
    // The landed render is checked at once, which draws the sketch again.
    expect(world.prepare.calls).toHaveLength(2);
    expect(world.prepare.calls[0]?.fixtures).toEqual(project.fixtures);
    const { versions } = store.getState().project;
    expect(versions).toHaveLength(1);
    const [version] = versions;
    expect(version?.snapshot).toEqual({
      fixtures: project.fixtures,
      light: project.light,
      collectionId: TEST_COLLECTION_ID,
    });
    expect(Number.isNaN(Date.parse(version?.createdAt ?? ""))).toBe(false);
    const stored = await world.images.get(version?.imageUrl ?? "");
    expect(await stored?.text()).toBe("render");
    expect(store.getState().renderActivity.status).toBe("idle");
    expect(store.getState().shownVersionId).toBeNull();
  });

  it("sends the project's collection with the render, the default one when it names none", async () => {
    const plain = await openStep3({}, { collectionId: undefined });
    await plain.store.getState().render();
    expect(plain.world.api.renderCalls[0]?.collection).toBe(
      DEFAULT_COLLECTION_ID,
    );
    const other = CollectionIdSchema.options.find(
      (id) => id !== DEFAULT_COLLECTION_ID,
    );
    expect(other).toBeDefined();
    const named = await openStep3({}, { collectionId: other });
    await named.store.getState().render();
    expect(named.world.api.renderCalls[0]?.collection).toBe(other);
  });

  it("sends the arrangement that was prepared with the request", async () => {
    const arrangement: Arrangement = [
      {
        type: "rail",
        origin: "added",
        pieces: [
          { product: "Wollmantel", display: "hanging_front", quantity: 3 },
        ],
      },
    ];
    const { world, store } = await openStep3({}, {}, [], arrangement);
    await store.getState().render();
    expect(world.api.renderCalls[0]?.arrangement).toEqual(arrangement);
  });

  it("is running while the call is out, and refuses a second one", async () => {
    const answer =
      deferred<Awaited<ReturnType<NonNullable<FakeApiHandlers["render"]>>>>();
    const { world, store } = await openStep3({ render: () => answer.promise });
    const first = store.getState().render();
    await tick();
    expect(store.getState().renderActivity.status).toBe("running");
    await store.getState().render();
    expect(world.api.renderCalls).toHaveLength(1);
    answer.resolve({ ok: true, value: pngBlob("render") });
    await first;
    expect(versionIds(store)).toHaveLength(1);
  });

  it.each(["model_failed", "not_configured", "model_timeout"] as const)(
    "keeps the code %s, adds no version and stores nothing",
    async (code) => {
      const { world, store } = await openStep3({
        render: () => Promise.resolve({ ok: false, code }),
      });
      const before = world.images.keys();
      await store.getState().render();
      expect(store.getState().renderActivity).toEqual({
        status: "failed",
        code,
      });
      expect(versionIds(store)).toEqual([]);
      expect(world.images.keys()).toEqual(before);
    },
  );

  it("carries the seconds of a rate limit", async () => {
    const { store } = await openStep3({
      render: () =>
        Promise.resolve({
          ok: false,
          code: "rate_limited",
          retryAfterSeconds: 120,
        }),
    });
    await store.getState().render();
    expect(store.getState().renderActivity).toEqual({
      status: "failed",
      code: "rate_limited",
      retryAfterSeconds: 120,
    });
  });

  it("can be tried again after an error", async () => {
    let answers = 0;
    const { store } = await openStep3({
      render: () => {
        answers += 1;
        return Promise.resolve(
          answers === 1
            ? { ok: false, code: "model_failed" }
            : { ok: true, value: pngBlob("render") },
        );
      },
    });
    await store.getState().render();
    await store.getState().render();
    expect(store.getState().renderActivity.status).toBe("idle");
    expect(versionIds(store)).toHaveLength(1);
  });

  it("fails with read, and sends nothing, when the sketch cannot be drawn", async () => {
    const { world, store } = await openStep3();
    world.prepare.failNext();
    await store.getState().render();
    expect(store.getState().renderActivity).toEqual({
      status: "failed",
      code: "read",
    });
    expect(world.api.renderCalls).toHaveLength(0);
  });

  it("fails with storage, and keeps no version, when the result cannot be stored", async () => {
    const { world, store } = await openStep3();
    // The photo is read first; only the result is put.
    world.images.failNextPut();
    await store.getState().render();
    expect(store.getState().renderActivity).toEqual({
      status: "failed",
      code: "storage",
    });
    expect(versionIds(store)).toEqual([]);
  });

  it("does nothing without a placed product", async () => {
    const { world, store } = await openStep3({}, { fixtures: [] });
    await store.getState().render();
    expect(world.api.renderCalls).toHaveLength(0);
    expect(store.getState().renderActivity.status).toBe("idle");
  });

  it("keeps the newest five and removes the image of the one that fell off", async () => {
    const ids = ["v1", "v2", "v3", "v4", "v5"];
    const { world, store } = await openStep3({}, {}, ids);
    expect(ids).toHaveLength(MAX_VERSIONS);
    const oldest = store.getState().project.versions.at(-1);
    await store.getState().render();
    await tick();
    const { versions } = store.getState().project;
    expect(versions).toHaveLength(MAX_VERSIONS);
    expect(versions.map((version) => version.id)).not.toContain(oldest?.id);
    expect(versions[1]?.id).toBe("v1");
    expect(world.images.blobs.has(oldest?.imageUrl ?? "")).toBe(false);
    for (const version of versions) {
      expect(world.images.blobs.has(version.imageUrl)).toBe(true);
    }
  });

  it("keeps the versions over a reload", async () => {
    const { world, store } = await openStep3();
    await store.getState().render();
    const reloaded = world.newStore("again");
    expect(versionIds(reloaded)).toEqual(versionIds(store));
    expect(reloaded.getState().renderActivity.status).toBe("idle");
  });
});

describe("cancelRender", () => {
  it("aborts the call, goes idle, and keeps nothing of a late answer", async () => {
    const answer =
      deferred<Awaited<ReturnType<NonNullable<FakeApiHandlers["render"]>>>>();
    const { world, store } = await openStep3({ render: () => answer.promise });
    const before = world.images.keys();
    const pending = store.getState().render();
    await tick();
    store.getState().cancelRender();
    expect(world.api.renderCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().renderActivity.status).toBe("idle");
    answer.resolve({ ok: true, value: pngBlob("render") });
    await pending;
    expect(versionIds(store)).toEqual([]);
    expect(world.images.keys()).toEqual(before);
    expect(store.getState().renderActivity.status).toBe("idle");
  });

  it("lets a new render start after a cancel", async () => {
    const answers = [
      deferred<Awaited<ReturnType<NonNullable<FakeApiHandlers["render"]>>>>(),
    ];
    let count = 0;
    const { world, store } = await openStep3({
      render: () => {
        count += 1;
        return count === 1
          ? (answers[0]?.promise ?? Promise.reject(new Error("none")))
          : Promise.resolve({ ok: true, value: pngBlob("second") });
      },
    });
    const first = store.getState().render();
    await tick();
    store.getState().cancelRender();
    await store.getState().render();
    answers[0]?.resolve({ ok: true, value: pngBlob("first") });
    await first;
    expect(world.api.renderCalls).toHaveLength(2);
    expect(versionIds(store)).toHaveLength(1);
    const kept = store.getState().project.versions[0];
    expect(await (await world.images.get(kept?.imageUrl ?? ""))?.text()).toBe(
      "second",
    );
  });

  it("keeps a late storage failure of the cancelled run from touching the new run", async () => {
    const second =
      deferred<Awaited<ReturnType<NonNullable<FakeApiHandlers["render"]>>>>();
    let count = 0;
    const { world, store } = await openStep3({
      render: () => {
        count += 1;
        return count === 1
          ? Promise.resolve({ ok: true, value: pngBlob("first") })
          : second.promise;
      },
    });
    let rejectPut: (reason: Error) => void = () => undefined;
    const slowPut = new Promise<string>((_resolve, reject) => {
      rejectPut = reject;
    });
    const memoryPut = world.images.put;
    let puts = 0;
    (world.images as { put: typeof world.images.put }).put = (blob) => {
      puts += 1;
      return puts === 1 ? slowPut : memoryPut(blob);
    };
    const first = store.getState().render();
    await tick();
    expect(puts).toBe(1);
    store.getState().cancelRender();
    const next = store.getState().render();
    await tick();
    expect(store.getState().renderActivity.status).toBe("running");
    rejectPut(new Error("quota"));
    await first;
    expect(store.getState().renderActivity.status).toBe("running");
    await store.getState().render();
    expect(world.api.renderCalls).toHaveLength(2);
    second.resolve({ ok: true, value: pngBlob("second") });
    await next;
    expect(store.getState().renderActivity.status).toBe("idle");
    expect(versionIds(store)).toHaveLength(1);
  });

  it("does nothing when no render runs", async () => {
    const { store } = await openStep3();
    const before = store.getState();
    store.getState().cancelRender();
    expect(store.getState()).toBe(before);
  });
});

describe("versions and the photo", () => {
  it("removes every version image, with the photos, when the photo is replaced", async () => {
    const { world, store } = await openStep3({}, {}, ["v1", "v2"]);
    const keys = store.getState().project.versions.map((v) => v.imageUrl);
    await store
      .getState()
      .choosePhoto(new File(["new"], "new.png", { type: "image/png" }));
    expect(store.getState().project.versions).toEqual([]);
    for (const key of keys) {
      expect(world.images.blobs.has(key)).toBe(false);
    }
    // Only the new working photo is left.
    expect(world.images.keys()).toHaveLength(1);
  });

  it("removes every version image on a fresh start", async () => {
    const { world, store } = await openStep3({}, {}, ["v1", "v2", "v3"]);
    store.getState().startOver();
    await tick();
    expect(store.getState().project.versions).toEqual([]);
    expect(world.images.keys()).toEqual([]);
  });

  it("drops the answer of a render that was running when the photo was replaced", async () => {
    const answer =
      deferred<Awaited<ReturnType<NonNullable<FakeApiHandlers["render"]>>>>();
    const { world, store } = await openStep3({ render: () => answer.promise });
    const pending = store.getState().render();
    await tick();
    store.getState().startOver();
    expect(world.api.renderCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().renderActivity.status).toBe("idle");
    answer.resolve({ ok: true, value: pngBlob("render") });
    await pending;
    await tick();
    expect(store.getState().project.versions).toEqual([]);
    expect(world.images.keys()).toEqual([]);
  });

  it.each([
    [
      "resetCleared",
      (store: StoreApi<WallState>) => {
        store.getState().resetCleared();
      },
    ],
    [
      "clearedMissing",
      (store: StoreApi<WallState>) => {
        store
          .getState()
          .clearedMissing(store.getState().project.clearedPhotoUrl ?? "");
      },
    ],
  ] as const)(
    "%s stops a running render and drops the versions with their images",
    async (_name, discard) => {
      const answer =
        deferred<Awaited<ReturnType<NonNullable<FakeApiHandlers["render"]>>>>();
      const { world, store } = await openStep3(
        { render: () => answer.promise },
        {},
        ["v1", "v2"],
      );
      const keys = store.getState().project.versions.map((v) => v.imageUrl);
      store.getState().showVersion("v2");
      const pending = store.getState().render();
      await tick();
      discard(store);
      await tick();
      expect(world.api.renderCalls[0]?.signal?.aborted).toBe(true);
      expect(store.getState().renderActivity.status).toBe("idle");
      expect(store.getState().shownVersionId).toBeNull();
      expect(versionIds(store)).toEqual([]);
      for (const key of keys) {
        expect(world.images.blobs.has(key)).toBe(false);
      }
      const before = world.images.keys();
      answer.resolve({ ok: true, value: pngBlob("late") });
      await pending;
      await tick();
      expect(versionIds(store)).toEqual([]);
      expect(store.getState().renderActivity.status).toBe("idle");
      expect(world.images.keys()).toEqual(before);
    },
  );

  it("shows the chosen version, and the newest again after a render", async () => {
    const { store } = await openStep3({}, {}, ["v1", "v2"]);
    store.getState().showVersion("v2");
    expect(store.getState().shownVersionId).toBe("v2");
    store.getState().showVersion("unknown");
    expect(store.getState().shownVersionId).toBe("v2");
    await store.getState().render();
    expect(store.getState().shownVersionId).toBeNull();
  });

  it("drops a version whose image is gone from the store", async () => {
    const { store } = await openStep3({}, {}, ["v1", "v2"]);
    const gone = store.getState().project.versions[0];
    store.getState().showVersion("v1");
    store.getState().versionMissing(gone?.imageUrl ?? "");
    expect(versionIds(store)).toEqual(["v2"]);
    expect(store.getState().shownVersionId).toBeNull();
  });
});

describe("reveal", () => {
  it("marks the version that landed, and clears the mark when the reveal is done", async () => {
    const { store } = await openStep3({}, {}, ["v1"]);
    expect(store.getState().revealVersionId).toBeNull();
    await store.getState().render();
    const [newest] = store.getState().project.versions;
    expect(store.getState().revealVersionId).toBe(newest?.id);
    store.getState().revealDone();
    expect(store.getState().revealVersionId).toBeNull();
  });

  it("is not set by picking a version, and a pick ends a reveal that is under way", async () => {
    const { store } = await openStep3({}, {}, ["v1", "v2"]);
    store.getState().showVersion("v2");
    expect(store.getState().revealVersionId).toBeNull();
    await store.getState().render();
    expect(store.getState().revealVersionId).not.toBeNull();
    store.getState().showVersion("v1");
    expect(store.getState().revealVersionId).toBeNull();
  });

  it("is not set by a render that fails, and is not kept over a reload", async () => {
    const { world, store } = await openStep3({
      render: () => Promise.resolve({ ok: false, code: "model_failed" }),
    });
    await store.getState().render();
    expect(store.getState().revealVersionId).toBeNull();
    const ok = await openStep3();
    await ok.store.getState().render();
    expect(ok.store.getState().revealVersionId).not.toBeNull();
    expect(world.newStore("again").getState().revealVersionId).toBeNull();
    expect(ok.world.newStore("again").getState().revealVersionId).toBeNull();
  });

  it("is forgotten when the photo is replaced", async () => {
    const { store } = await openStep3();
    await store.getState().render();
    store.getState().startOver();
    expect(store.getState().revealVersionId).toBeNull();
  });
});

type VideoAnswer = Awaited<ReturnType<NonNullable<FakeApiHandlers["video"]>>>;

const clipOf = (store: StoreApi<WallState>, id: string): string | undefined =>
  store.getState().project.versions.find((version) => version.id === id)
    ?.videoUrl;

describe("makeVideo", () => {
  it("sends the version's png, stores the clip and puts its key on that version", async () => {
    const { world, store } = await openStep3({}, {}, ["v1", "v2"]);
    const image = world.images.blobs.get(
      store.getState().project.versions[1]?.imageUrl ?? "",
    );
    await store.getState().makeVideo("v2");
    expect(world.api.videoCalls).toHaveLength(1);
    expect(world.api.videoCalls[0]?.image).toBe(image);
    const key = clipOf(store, "v2");
    expect(key).toBeDefined();
    expect(world.images.blobs.get(key ?? "")?.type).toBe("video/mp4");
    expect(clipOf(store, "v1")).toBeUndefined();
    expect(store.getState().videoActivity.status).toBe("idle");
  });

  it("tells the server which of mannequin and table the filmed version contains", async () => {
    const { world, store } = await openStep3({}, {}, ["v1", "v2"]);
    const rail = store.getState().project.fixtures[0] as Fixture;
    const withFixtures = (id: string, types: FixtureType[]): void => {
      const { project } = store.getState();
      store.setState({
        project: {
          ...project,
          versions: project.versions.map((version) =>
            version.id === id
              ? {
                  ...version,
                  snapshot: {
                    ...version.snapshot,
                    fixtures: types.map((type) => ({ ...rail, type })),
                  },
                }
              : version,
          ),
        },
      });
    };
    withFixtures("v1", ["rail", "mannequin"]);
    withFixtures("v2", ["rail", "table"]);
    await store.getState().makeVideo("v1");
    await store.getState().makeVideo("v2");
    expect(world.api.videoCalls.map((call) => call.foreground)).toEqual([
      { mannequin: true, table: false },
      { mannequin: false, table: true },
    ]);
  });

  it("is running while the call is out, runs beside a render, and refuses a second one", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      { video: () => answer.promise },
      {},
      ["v1", "v2"],
    );
    const first = store.getState().makeVideo("v1");
    await tick();
    expect(store.getState().videoActivity.status).toBe("running");
    expect(store.getState().renderActivity.status).toBe("idle");
    await store.getState().makeVideo("v2");
    expect(world.api.videoCalls).toHaveLength(1);
    answer.resolve({ ok: true, value: mp4Blob() });
    await first;
    expect(clipOf(store, "v1")).toBeDefined();
  });

  it("does nothing for an unknown version or one that has a clip", async () => {
    const { world, store } = await openStep3({}, {}, ["v1"]);
    await store.getState().makeVideo("unknown");
    await store.getState().makeVideo("v1");
    await store.getState().makeVideo("v1");
    expect(world.api.videoCalls).toHaveLength(1);
  });

  it("fails with storage, and calls nothing, when the version's image is gone", async () => {
    const { world, store } = await openStep3({}, {}, ["v1"]);
    world.images.blobs.delete(
      store.getState().project.versions[0]?.imageUrl ?? "",
    );
    await store.getState().makeVideo("v1");
    expect(world.api.videoCalls).toHaveLength(0);
    expect(store.getState().videoActivity).toEqual({
      status: "failed",
      code: "storage",
    });
  });

  it("carries the error and the seconds of a rate limit, and can be tried again", async () => {
    let count = 0;
    const { store } = await openStep3(
      {
        video: () => {
          count += 1;
          return Promise.resolve(
            count === 1
              ? { ok: false, code: "rate_limited", retryAfterSeconds: 600 }
              : { ok: true, value: mp4Blob() },
          );
        },
      },
      {},
      ["v1"],
    );
    await store.getState().makeVideo("v1");
    expect(store.getState().videoActivity).toEqual({
      status: "failed",
      code: "rate_limited",
      retryAfterSeconds: 600,
    });
    expect(clipOf(store, "v1")).toBeUndefined();
    await store.getState().makeVideo("v1");
    expect(clipOf(store, "v1")).toBeDefined();
    expect(store.getState().videoActivity.status).toBe("idle");
  });

  it("fails with storage, and keeps no clip, when the result cannot be stored", async () => {
    const { world, store } = await openStep3({}, {}, ["v1"]);
    world.images.failNextPut();
    await store.getState().makeVideo("v1");
    expect(store.getState().videoActivity).toEqual({
      status: "failed",
      code: "storage",
    });
    expect(clipOf(store, "v1")).toBeUndefined();
  });

  it("keeps the clip over a reload", async () => {
    const { world, store } = await openStep3({}, {}, ["v1"]);
    await store.getState().makeVideo("v1");
    const reloaded = world.newStore("again");
    expect(clipOf(reloaded, "v1")).toBe(clipOf(store, "v1"));
    expect(reloaded.getState().videoActivity.status).toBe("idle");
  });

  it("writes onto the project as it is when the clip arrives, not as it was at the start", async () => {
    const answer = deferred<VideoAnswer>();
    const { store } = await openStep3({ video: () => answer.promise }, {}, [
      "v1",
    ]);
    const pending = store.getState().makeVideo("v1");
    await tick();
    await store.getState().render();
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    expect(versionIds(store)).toHaveLength(2);
    expect(clipOf(store, "v1")).toBeDefined();
  });
});

describe("cancelVideo", () => {
  it("aborts the call, goes idle, and keeps nothing of a late answer", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      { video: () => answer.promise },
      {},
      ["v1"],
    );
    const before = world.images.keys();
    const pending = store.getState().makeVideo("v1");
    await tick();
    store.getState().cancelVideo();
    expect(world.api.videoCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().videoActivity.status).toBe("idle");
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    expect(clipOf(store, "v1")).toBeUndefined();
    expect(world.images.keys()).toEqual(before);
  });

  it("removes a clip that was stored just before the run was cancelled", async () => {
    const { world, store } = await openStep3({}, {}, ["v1"]);
    const before = world.images.keys();
    const put = world.images.put;
    // The put resolves after the cancel: the clip is in the store, the run is stale.
    const release = deferred<undefined>();
    const slowPut: typeof put = async (blob) => {
      const key = await put(blob);
      await release.promise;
      return key;
    };
    Object.assign(world.images, { put: slowPut });
    const pending = store.getState().makeVideo("v1");
    await tick();
    store.getState().cancelVideo();
    release.resolve(undefined);
    await pending;
    expect(world.images.keys()).toEqual(before);
    expect(clipOf(store, "v1")).toBeUndefined();
  });

  it("does nothing when no video runs, and leaves a running render alone", async () => {
    const answer =
      deferred<Awaited<ReturnType<NonNullable<FakeApiHandlers["render"]>>>>();
    const { world, store } = await openStep3({ render: () => answer.promise });
    store.getState().cancelVideo();
    const pending = store.getState().render();
    await tick();
    store.getState().cancelVideo();
    expect(store.getState().renderActivity.status).toBe("running");
    expect(world.api.renderCalls[0]?.signal?.aborted).toBe(false);
    store.getState().cancelRender();
    answer.resolve({ ok: true, value: pngBlob() });
    await pending;
  });

  it("is not stopped by cancelling the render", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      {
        video: () => answer.promise,
        render: () => new Promise(() => undefined),
      },
      {},
      ["v1"],
    );
    const pending = store.getState().makeVideo("v1");
    void store.getState().render();
    await tick();
    store.getState().cancelRender();
    expect(world.api.videoCalls[0]?.signal?.aborted).toBe(false);
    expect(store.getState().videoActivity.status).toBe("running");
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    expect(clipOf(store, "v1")).toBeDefined();
  });
});

describe("clips and removal", () => {
  async function withClips(): Promise<
    Setup & { readonly clips: readonly string[] }
  > {
    const setup = await openStep3({}, {}, ["v1", "v2"]);
    await setup.store.getState().makeVideo("v1");
    await setup.store.getState().makeVideo("v2");
    return {
      ...setup,
      clips: setup.store
        .getState()
        .project.versions.flatMap((version) => version.videoUrl ?? []),
    };
  }

  it("removes the clip of the version that fell off the list", async () => {
    const ids = ["v1", "v2", "v3", "v4", "v5"];
    const { world, store } = await openStep3({}, {}, ids);
    await store.getState().makeVideo("v5");
    const clip = clipOf(store, "v5") ?? "";
    expect(world.images.blobs.has(clip)).toBe(true);
    await store.getState().render();
    await tick();
    expect(versionIds(store)).not.toContain("v5");
    expect(world.images.blobs.has(clip)).toBe(false);
  });

  it("removes the clip with the version whose image is gone", async () => {
    const { world, store, clips } = await withClips();
    const gone = store.getState().project.versions[0];
    store.getState().versionMissing(gone?.imageUrl ?? "");
    await tick();
    expect(versionIds(store)).toEqual(["v2"]);
    expect(world.images.blobs.has(clips[0] ?? "")).toBe(false);
    expect(world.images.blobs.has(clips[1] ?? "")).toBe(true);
  });

  it("removes every clip, with the photos, on a fresh start and when the photo is replaced", async () => {
    const first = await withClips();
    first.store.getState().startOver();
    await tick();
    expect(first.world.images.keys()).toEqual([]);
    const second = await withClips();
    await second.store
      .getState()
      .choosePhoto(new File(["new"], "new.png", { type: "image/png" }));
    await tick();
    expect(second.world.images.keys()).toHaveLength(1);
  });

  it("aborts a running video when the project is replaced, and keeps nothing of its answer", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      { video: () => answer.promise },
      {},
      ["v1"],
    );
    const pending = store.getState().makeVideo("v1");
    await tick();
    store.getState().startOver();
    expect(world.api.videoCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().videoActivity.status).toBe("idle");
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    await tick();
    expect(world.images.keys()).toEqual([]);
  });

  it("ends quietly, and stores nothing, when its version fell off the list meanwhile", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      { video: () => answer.promise },
      {},
      ["v1", "v2", "v3", "v4", "v5"],
    );
    const pending = store.getState().makeVideo("v5");
    await tick();
    await store.getState().render();
    await tick();
    expect(versionIds(store)).not.toContain("v5");
    const before = world.images.keys();
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    expect(world.images.keys()).toEqual(before);
    expect(store.getState().videoActivity.status).toBe("idle");
  });

  it("aborts the running video at once when a render drops its version", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      { video: () => answer.promise },
      {},
      ["v1", "v2", "v3", "v4", "v5"],
    );
    const pending = store.getState().makeVideo("v5");
    await tick();
    await store.getState().render();
    await tick();
    expect(versionIds(store)).not.toContain("v5");
    expect(world.api.videoCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().videoActivity.status).toBe("idle");
    const before = world.images.keys();
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    await tick();
    expect(world.images.keys()).toEqual(before);
    expect(
      store.getState().project.versions.some((v) => v.videoUrl !== undefined),
    ).toBe(false);
  });

  it("aborts the running video at once when its version's image is missing", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      { video: () => answer.promise },
      {},
      ["v1", "v2"],
    );
    const gone = store.getState().project.versions[0];
    const pending = store.getState().makeVideo("v1");
    await tick();
    store.getState().versionMissing(gone?.imageUrl ?? "");
    expect(versionIds(store)).toEqual(["v2"]);
    expect(world.api.videoCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().videoActivity.status).toBe("idle");
    await tick();
    const before = world.images.keys();
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    await tick();
    expect(world.images.keys()).toEqual(before);
    expect(
      store.getState().project.versions.some((v) => v.videoUrl !== undefined),
    ).toBe(false);
  });

  it("keeps the video running when a render drops a different version", async () => {
    const answer = deferred<VideoAnswer>();
    const { world, store } = await openStep3(
      { video: () => answer.promise },
      {},
      ["v1", "v2", "v3", "v4", "v5"],
    );
    const pending = store.getState().makeVideo("v1");
    await tick();
    await store.getState().render();
    await tick();
    expect(versionIds(store)).not.toContain("v5");
    expect(versionIds(store)).toContain("v1");
    expect(world.api.videoCalls[0]?.signal?.aborted).toBe(false);
    expect(store.getState().videoActivity.status).toBe("running");
    answer.resolve({ ok: true, value: mp4Blob() });
    await pending;
    expect(clipOf(store, "v1")).toBeDefined();
    expect(store.getState().videoActivity.status).toBe("idle");
  });
});
