import {
  CollectionIdSchema,
  DEFAULT_COLLECTION_ID,
  createFixture,
  placeProduct,
  type Fixture,
  type Light,
  type RenderCheck,
  type RenderFinding,
  type RenderVersion,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import type { WallState } from "../../src/wall/store.ts";
import { deferred, pngBlob, type FakeApiHandlers } from "./fake-api.ts";
import {
  createWorld,
  persist,
  placedRail,
  putGatedProject,
  type World,
} from "./world.ts";
import { TEST_COLLECTION_ID } from "./test-collection.ts";

type Setup = {
  readonly world: World;
  readonly store: StoreApi<WallState>;
};

type CheckAnswer = ApiResult<RenderCheck>;

const SNAPSHOT_LIGHT: Light = { kelvin: 2900, intensity: 40 };

const finding = (
  fix: string,
  severity: RenderFinding["severity"] = "major",
): RenderFinding => ({
  kind: "misplaced_piece",
  severity,
  text: `Abweichung: ${fix}`,
  fix,
});

const CHECK: RenderCheck = {
  verdict: "major",
  findings: [finding("Hang the coat on the rail.")],
};
const CLEAN: RenderCheck = { verdict: "ok", findings: [] };

const answer = (check: RenderCheck): Promise<CheckAnswer> =>
  Promise.resolve({ ok: true, value: check });

// A piece is placed: a version without one is a setup render, which is not checked.
const snapshotFixtures = (): Fixture[] => [
  placeProduct(
    createFixture({
      id: "snap-rail",
      type: "rail",
      origin: "added",
      x: 0.5,
      width: 0.2,
    }),
    0,
    "boss-suede-jacket",
  ),
];

/** A store on step 3 with versions rendered before; their snapshots differ from the live project. */
async function openStep3(
  handlers: FakeApiHandlers = {},
  versionIds: readonly string[] = [],
  checks: Readonly<Record<string, RenderCheck>> = {},
): Promise<Setup> {
  const world = createWorld(handlers);
  const versions: RenderVersion[] = [];
  for (const id of versionIds) {
    const check = checks[id];
    versions.push({
      id,
      createdAt: "2026-11-25T10:00:00.000Z",
      imageUrl: await world.images.put(pngBlob(`render-${id}`)),
      ...(check === undefined ? {} : { check }),
      snapshot: { fixtures: snapshotFixtures(), light: SNAPSHOT_LIGHT },
    });
  }
  const project = await putGatedProject(world.images, {
    fixtures: [placedRail()],
    versions,
  });
  persist(world, { step: 3, project });
  return { world, store: world.newStore() };
}

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const versionOf = (
  store: StoreApi<WallState>,
  id: string,
): RenderVersion | undefined =>
  store.getState().project.versions.find((version) => version.id === id);

describe("a landed render", () => {
  it("is checked at once, and the answer lands on the new version", async () => {
    const { world, store } = await openStep3({
      checkRender: () => answer(CHECK),
    });
    await store.getState().render();
    await tick();
    const [version] = store.getState().project.versions;
    expect(world.api.checkCalls).toHaveLength(1);
    expect(version?.check).toEqual(CHECK);
    expect(store.getState().checkActivity.status).toBe("idle");
    expect(store.getState().checkingVersionId).toBeNull();
  });

  it("sends the stored picture, the sketch, the region, the light and the arrangement", async () => {
    const arrangement = [
      {
        type: "rail" as const,
        origin: "added" as const,
        pieces: [
          {
            product: "Wollmantel",
            display: "hanging_front" as const,
            quantity: 3,
          },
        ],
      },
    ];
    const world = createWorld(
      { checkRender: () => answer(CLEAN) },
      arrangement,
    );
    const project = await putGatedProject(world.images, {
      fixtures: [placedRail()],
    });
    persist(world, { step: 3, project });
    const store = world.newStore();
    await store.getState().render();
    await tick();
    const [call] = world.api.checkCalls;
    expect(await call?.picture.text()).toBe("render");
    expect(await call?.sketch.text()).toBe("sketch");
    expect(call?.region).toEqual(project.region);
    expect(call?.light).toEqual(project.light);
    expect(call?.arrangement).toEqual(arrangement);
    expect(call?.signal?.aborted).toBe(false);
  });

  it("sends the collection of the project, the default one when it names none", async () => {
    const { world, store } = await openStep3({
      checkRender: () => answer(CLEAN),
    });
    const { project } = store.getState();
    store.setState({ project: { ...project, collectionId: undefined } });
    await store.getState().render();
    await tick();
    expect(world.api.checkCalls[0]?.collection).toBe(DEFAULT_COLLECTION_ID);
  });

  it("sends the collection of a version's sign for that version, else the project's", async () => {
    const other = CollectionIdSchema.options.find(
      (id) => id !== TEST_COLLECTION_ID,
    );
    expect(other).toBeDefined();
    const { world, store } = await openStep3(
      { checkRender: () => answer(CLEAN) },
      ["v1", "v2"],
    );
    const { project } = store.getState();
    store.setState({
      project: {
        ...project,
        versions: project.versions.map((version) =>
          version.id === "v1" && other !== undefined
            ? {
                ...version,
                snapshot: {
                  ...version.snapshot,
                  sign: { collectionId: other, x: 0.5, y: 0.2, size: 0.05 },
                },
              }
            : version,
        ),
      },
    });
    await store.getState().checkVersion("v1");
    await store.getState().checkVersion("v2");
    expect(world.api.checkCalls.map((call) => call.collection)).toEqual([
      other,
      TEST_COLLECTION_ID,
    ]);
  });

  it("is running while the check is out, and the picture is there already", async () => {
    const pending = deferred<CheckAnswer>();
    const { store } = await openStep3({ checkRender: () => pending.promise });
    await store.getState().render();
    await tick();
    const [version] = store.getState().project.versions;
    expect(version?.check).toBeUndefined();
    expect(store.getState().renderActivity.status).toBe("idle");
    expect(store.getState().checkActivity.status).toBe("running");
    expect(store.getState().checkingVersionId).toBe(version?.id);
    pending.resolve({ ok: true, value: CLEAN });
    await tick();
    expect(store.getState().project.versions[0]?.check).toEqual(CLEAN);
  });

  it("keeps the picture, unchecked, when the check fails", async () => {
    const { store } = await openStep3({
      checkRender: () => Promise.resolve({ ok: false, code: "model_timeout" }),
    });
    await store.getState().render();
    await tick();
    const [version] = store.getState().project.versions;
    expect(store.getState().project.versions).toHaveLength(1);
    expect(version?.check).toBeUndefined();
    expect(store.getState().renderActivity.status).toBe("idle");
    expect(store.getState().checkActivity).toEqual({
      status: "failed",
      code: "model_timeout",
    });
    // The block says which version the failure belongs to.
    expect(store.getState().checkingVersionId).toBe(version?.id);
  });
});

describe("checkVersion", () => {
  it("checks a version rendered before, with the plan of its snapshot", async () => {
    const { world, store } = await openStep3(
      { checkRender: () => answer(CHECK) },
      ["v1"],
    );
    await store.getState().checkVersion("v1");
    expect(world.prepare.calls[0]?.fixtures).toEqual(snapshotFixtures());
    expect(world.api.checkCalls[0]?.light).toEqual(SNAPSHOT_LIGHT);
    expect(await world.api.checkCalls[0]?.picture.text()).toBe("render-v1");
    expect(versionOf(store, "v1")?.check).toEqual(CHECK);
    expect(store.getState().checkActivity.status).toBe("idle");
  });

  it("carries the code and the seconds of a rate limit, and can be tried again", async () => {
    let calls = 0;
    const { store } = await openStep3(
      {
        checkRender: () => {
          calls += 1;
          return calls === 1
            ? Promise.resolve({
                ok: false,
                code: "rate_limited",
                retryAfterSeconds: 120,
              })
            : answer(CLEAN);
        },
      },
      ["v1"],
    );
    await store.getState().checkVersion("v1");
    expect(store.getState().checkActivity).toEqual({
      status: "failed",
      code: "rate_limited",
      retryAfterSeconds: 120,
    });
    expect(store.getState().checkingVersionId).toBe("v1");
    expect(versionOf(store, "v1")?.check).toBeUndefined();
    await store.getState().checkVersion("v1");
    expect(store.getState().checkActivity.status).toBe("idle");
    expect(store.getState().checkingVersionId).toBeNull();
    expect(versionOf(store, "v1")?.check).toEqual(CLEAN);
  });

  it("fails with storage, and calls nothing, when the version's image is gone", async () => {
    const { world, store } = await openStep3({}, ["v1"]);
    await world.images.remove(versionOf(store, "v1")?.imageUrl ?? "");
    await store.getState().checkVersion("v1");
    expect(world.api.checkCalls).toEqual([]);
    expect(store.getState().checkActivity).toEqual({
      status: "failed",
      code: "storage",
    });
  });

  it("fails with read, and calls nothing, when the sketch cannot be drawn", async () => {
    const { world, store } = await openStep3({}, ["v1"]);
    world.prepare.failNext();
    await store.getState().checkVersion("v1");
    expect(world.api.checkCalls).toEqual([]);
    expect(store.getState().checkActivity).toEqual({
      status: "failed",
      code: "read",
    });
  });

  it("does nothing for an unknown version", async () => {
    const { world, store } = await openStep3({}, ["v1"]);
    await store.getState().checkVersion("nope");
    expect(world.api.checkCalls).toEqual([]);
    expect(store.getState().checkActivity.status).toBe("idle");
  });

  it("aborts the running check when a new one starts, and keeps nothing of the old answer", async () => {
    const first = deferred<CheckAnswer>();
    let calls = 0;
    const { world, store } = await openStep3(
      {
        checkRender: () => {
          calls += 1;
          return calls === 1 ? first.promise : answer(CLEAN);
        },
      },
      ["v1", "v2"],
    );
    const running = store.getState().checkVersion("v1");
    await tick();
    await store.getState().checkVersion("v2");
    expect(world.api.checkCalls[0]?.signal?.aborted).toBe(true);
    expect(world.api.checkCalls[1]?.signal?.aborted).toBe(false);
    first.resolve({ ok: true, value: CHECK });
    await running;
    expect(versionOf(store, "v1")?.check).toBeUndefined();
    expect(versionOf(store, "v2")?.check).toEqual(CLEAN);
    expect(store.getState().checkActivity.status).toBe("idle");
  });

  it("writes onto the project as it is when the answer arrives", async () => {
    const pending = deferred<CheckAnswer>();
    const { store } = await openStep3({ checkRender: () => pending.promise }, [
      "v1",
    ]);
    const running = store.getState().checkVersion("v1");
    await tick();
    store.getState().setLight({ kelvin: 4000 });
    pending.resolve({ ok: true, value: CHECK });
    await running;
    expect(store.getState().project.light.kelvin).toBe(4000);
    expect(versionOf(store, "v1")?.check).toEqual(CHECK);
  });

  it("keeps the check over a reload", async () => {
    const { world, store } = await openStep3(
      { checkRender: () => answer(CHECK) },
      ["v1"],
    );
    await store.getState().checkVersion("v1");
    const reloaded = world.newStore();
    expect(versionOf(reloaded, "v1")?.check).toEqual(CHECK);
    expect(reloaded.getState().checkActivity.status).toBe("idle");
  });
});

describe("a check and the list of versions", () => {
  it("is aborted at once when its version's image is missing", async () => {
    const pending = deferred<CheckAnswer>();
    const { world, store } = await openStep3(
      { checkRender: () => pending.promise },
      ["v1", "v2"],
    );
    const gone = versionOf(store, "v1")?.imageUrl ?? "";
    const running = store.getState().checkVersion("v1");
    await tick();
    store.getState().versionMissing(gone);
    expect(world.api.checkCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().checkActivity.status).toBe("idle");
    expect(store.getState().checkingVersionId).toBeNull();
    pending.resolve({ ok: true, value: CHECK });
    await running;
    expect(store.getState().project.versions.map(({ id }) => id)).toEqual([
      "v2",
    ]);
  });

  it("is aborted when a render drops its version, and the new version is checked instead", async () => {
    const pending = deferred<CheckAnswer>();
    let calls = 0;
    const { world, store } = await openStep3(
      {
        checkRender: () => {
          calls += 1;
          return calls === 1 ? pending.promise : answer(CLEAN);
        },
      },
      ["v1", "v2", "v3", "v4", "v5"],
    );
    const running = store.getState().checkVersion("v5");
    await tick();
    await store.getState().render();
    await tick();
    expect(world.api.checkCalls[0]?.signal?.aborted).toBe(true);
    pending.resolve({ ok: true, value: CHECK });
    await running;
    const ids = store.getState().project.versions.map(({ id }) => id);
    expect(ids).not.toContain("v5");
    expect(store.getState().project.versions[0]?.check).toEqual(CLEAN);
  });

  it("is aborted by «Neu beginnen», and nothing of its answer is kept", async () => {
    const pending = deferred<CheckAnswer>();
    const { world, store } = await openStep3(
      { checkRender: () => pending.promise },
      ["v1"],
    );
    const running = store.getState().checkVersion("v1");
    await tick();
    store.getState().startOver();
    expect(world.api.checkCalls[0]?.signal?.aborted).toBe(true);
    expect(store.getState().checkActivity.status).toBe("idle");
    expect(store.getState().checkingVersionId).toBeNull();
    pending.resolve({ ok: true, value: CHECK });
    await running;
    expect(store.getState().project.versions).toEqual([]);
    expect(store.getState().checkActivity.status).toBe("idle");
  });
});

describe("a corrected render", () => {
  const findings = [
    finding("minor one", "minor"),
    finding("major one"),
    finding("major two"),
    finding("major three"),
    finding("minor two", "minor"),
  ];
  const WITH_FINDINGS: RenderCheck = { verdict: "major", findings };

  it("renders the snapshot of the checked version with the corrections, major first, at most four", async () => {
    const { world, store } = await openStep3(
      { checkRender: () => answer(CLEAN) },
      ["v1"],
      { v1: WITH_FINDINGS },
    );
    await store.getState().render({ correct: "v1" });
    await tick();
    const [call] = world.api.renderCalls;
    expect(world.api.renderCalls).toHaveLength(1);
    expect(call?.corrections).toEqual([
      "major one",
      "major two",
      "major three",
      "minor one",
    ]);
    expect(world.prepare.calls[0]?.fixtures).toEqual(snapshotFixtures());
    expect(call?.light).toEqual(SNAPSHOT_LIGHT);
    expect(call?.region).toEqual(store.getState().project.region);
  });

  it("adds a new version marked as corrected, with the snapshot, and leaves the checked one", async () => {
    const { store } = await openStep3(
      { checkRender: () => answer(CLEAN) },
      ["v1"],
      { v1: WITH_FINDINGS },
    );
    await store.getState().render({ correct: "v1" });
    await tick();
    const [newest, old] = store.getState().project.versions;
    expect(old?.id).toBe("v1");
    expect(old?.check).toEqual(WITH_FINDINGS);
    expect(old?.corrected).toBeUndefined();
    expect(newest?.corrected).toBe(true);
    // A version stored before the brand was kept gets the project's brand on the new one.
    expect(newest?.snapshot).toEqual({
      ...old?.snapshot,
      collectionId: TEST_COLLECTION_ID,
    });
    expect(store.getState().shownVersionId).toBeNull();
  });

  it("checks the corrected version like any other, and a further round takes only its findings", async () => {
    const second: RenderCheck = {
      verdict: "minor",
      findings: [finding("only the new one", "minor")],
    };
    const { world, store } = await openStep3(
      { checkRender: () => answer(second) },
      ["v1"],
      { v1: WITH_FINDINGS },
    );
    await store.getState().render({ correct: "v1" });
    await tick();
    const newest = store.getState().project.versions[0];
    expect(newest?.check).toEqual(second);
    await store.getState().render({ correct: newest?.id ?? "" });
    expect(world.api.renderCalls[1]?.corrections).toEqual(["only the new one"]);
  });

  it("sends no corrections with a plain render, and does not mark its version", async () => {
    const { world, store } = await openStep3(
      { checkRender: () => answer(CLEAN) },
      ["v1"],
      { v1: WITH_FINDINGS },
    );
    await store.getState().render();
    await tick();
    expect(world.api.renderCalls[0]).not.toHaveProperty("corrections");
    expect(store.getState().project.versions[0]?.corrected).toBeUndefined();
  });

  it.each([
    ["an unknown version", "nope"],
    ["a version without a check", "v2"],
    ["a version whose check has no findings", "v3"],
  ])("does nothing for %s", async (_name, id) => {
    const { world, store } = await openStep3({}, ["v1", "v2", "v3"], {
      v1: WITH_FINDINGS,
      v3: CLEAN,
    });
    await store.getState().render({ correct: id });
    expect(world.api.renderCalls).toEqual([]);
    expect(store.getState().renderActivity.status).toBe("idle");
    expect(store.getState().project.versions).toHaveLength(3);
  });

  it("refuses while a render runs", async () => {
    const pending = deferred<ApiResult<Blob>>();
    const { world, store } = await openStep3(
      { render: () => pending.promise },
      ["v1"],
      { v1: WITH_FINDINGS },
    );
    const running = store.getState().render();
    await tick();
    await store.getState().render({ correct: "v1" });
    expect(world.api.renderCalls).toHaveLength(1);
    pending.resolve({ ok: true, value: pngBlob("render") });
    await running;
  });

  it("renders without a piece on the live wall, the snapshot has them", async () => {
    const { world, store } = await openStep3(
      { checkRender: () => answer(CLEAN) },
      ["v1"],
      { v1: WITH_FINDINGS },
    );
    store.getState().removeFixture("placed-rail");
    await store.getState().render({ correct: "v1" });
    expect(world.api.renderCalls).toHaveLength(1);
  });

  it("fails like a render does, and marks no version", async () => {
    const { store } = await openStep3(
      { render: () => Promise.resolve({ ok: false, code: "model_failed" }) },
      ["v1"],
      { v1: WITH_FINDINGS },
    );
    await store.getState().render({ correct: "v1" });
    expect(store.getState().renderActivity).toEqual({
      status: "failed",
      code: "model_failed",
    });
    expect(store.getState().project.versions).toHaveLength(1);
  });
});

describe("persistence", () => {
  it("keeps the activity of the check out of the stored state", async () => {
    const { world, store } = await openStep3({}, ["v1"]);
    await store.getState().checkVersion("v1");
    const stored = world.storage.getItem("wall-configurator") ?? "";
    expect(stored).not.toContain("checkActivity");
    expect(stored).not.toContain("checkingVersionId");
  });
});
