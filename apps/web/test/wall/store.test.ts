import { EXAMPLE_PROJECT, ProjectSchema } from "@vm-planner/wall";
import { describe, expect, it, vi } from "vitest";
import { STORAGE_KEY } from "../../src/wall/store.ts";
import {
  FAKE_DETECTED,
  deferred,
  pngBlob,
  type DetectCall,
} from "./fake-api.ts";
import {
  REGION,
  createWorld,
  persist,
  placedRail,
  putGatedProject,
} from "./world.ts";
import type { ApiResult } from "../../src/wall/api.ts";
import type { DetectedDraft } from "@vm-planner/wall";

const jpeg = (): File => new File(["jpeg"], "shop.jpg", { type: "image/jpeg" });

describe("wall store: persistence", () => {
  it("starts on step 1 with a schema-valid fresh project", () => {
    const { step, project } = createWorld().newStore().getState();
    expect(step).toBe(1);
    expect(project.id).toBe("id-1");
    expect(ProjectSchema.safeParse(project).success).toBe(true);
  });

  it("is read back equal by a second store on the same storage", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, {
      detected: EXAMPLE_PROJECT.detected,
      fixtures: EXAMPLE_PROJECT.fixtures,
    });
    world.newStore().setState({ step: 3, project });
    const second = world.newStore("other").getState();
    expect(second.step).toBe(3);
    expect(second.project).toEqual(project);
  });

  it("gives a fresh project on step 1 for corrupt JSON", () => {
    const world = createWorld();
    world.storage.setItem(STORAGE_KEY, "{not json");
    const { step, project } = world.newStore().getState();
    expect(step).toBe(1);
    expect(project.id).toBe("id-1");
  });

  it("gives a fresh project on step 1 for a value that fails the schema", () => {
    const world = createWorld();
    persist(world, {
      step: 3,
      project: { ...EXAMPLE_PROJECT, light: { kelvin: 9000, intensity: 80 } },
    });
    const { step, project } = world.newStore().getState();
    expect(step).toBe(1);
    expect(project.id).toBe("id-1");
    expect(project.light.kelvin).toBe(3500);
  });

  it("gives a fresh project for a step outside 1 to 3", () => {
    const world = createWorld();
    persist(world, { step: 7, project: EXAMPLE_PROJECT });
    expect(world.newStore().getState().step).toBe(1);
  });

  it("cuts a stored step 2 without a cleared photo back to step 1", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, {
      clearedPhotoUrl: null,
    });
    persist(world, { step: 2, project });
    const state = world.newStore().getState();
    expect(state.step).toBe(1);
    expect(state.project).toEqual(project);
  });

  it("keeps a stored step 3 with a cleared photo", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, {
      fixtures: [placedRail()],
    });
    persist(world, { step: 3, project });
    expect(world.newStore().getState().step).toBe(3);
  });
});

describe("wall store: the gate", () => {
  it("does not leave step 1 without a cleared photo", () => {
    const store = createWorld().newStore();
    store.getState().next();
    store.getState().goToStep(2);
    store.getState().goToStep(3);
    expect(store.getState().step).toBe(1);
  });

  it("moves between steps and clamps at both ends with a cleared photo", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, {
      fixtures: [placedRail()],
    });
    persist(world, { step: 1, project });
    const store = world.newStore();
    store.getState().back();
    expect(store.getState().step).toBe(1);
    store.getState().next();
    store.getState().next();
    expect(store.getState().step).toBe(3);
    store.getState().next();
    expect(store.getState().step).toBe(3);
    store.getState().goToStep(2);
    expect(store.getState().step).toBe(2);
    store.getState().back();
    expect(store.getState().step).toBe(1);
  });

  it("opens with the confirmed-empty photo and closes again on reset", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    store.getState().confirmEmpty();
    store.getState().next();
    expect(store.getState().step).toBe(2);
    store.getState().back();
    store.getState().resetCleared();
    store.getState().next();
    expect(store.getState().step).toBe(1);
  });

  it("cuts the step when the cleared photo goes", async () => {
    const world = createWorld();
    persist(world, { step: 2, project: await putGatedProject(world.images) });
    const store = world.newStore();
    expect(store.getState().step).toBe(2);
    store.getState().resetCleared();
    expect(store.getState().step).toBe(1);
  });

  it("adopts the kept entries when step 1 is left forwards", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const [first, second] = store.getState().project.detected;
    store.getState().toggleKeep(second?.id ?? "", false);
    store.getState().confirmEmpty();
    expect(store.getState().project.fixtures).toEqual([]);
    store.getState().next();
    const { fixtures } = store.getState().project;
    expect(fixtures.map((fixture) => fixture.id)).toEqual([first?.id]);
    expect(fixtures[0]?.origin).toBe("detected");
  });
});

describe("wall store: choosePhoto", () => {
  it("fails at once, without a call, for a type other than JPEG or PNG", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store
      .getState()
      .choosePhoto(new File(["x"], "a.gif", { type: "image/gif" }));
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "unsupported_photo",
    });
    expect(world.api.preparePhotoCalls).toHaveLength(0);
    expect(store.getState().project.photoUrl).toBeNull();
  });

  it("stores the prepared photo and starts a new project on step 1", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    const { project, photoActivity, step } = store.getState();
    expect(photoActivity.status).toBe("idle");
    expect(step).toBe(1);
    expect(project.id).toBe("id-2");
    expect(project.photoUrl).toMatch(/^idb:/);
    const blob = await world.images.get(project.photoUrl ?? "");
    expect(await blob?.text()).toBe("working");
    expect(world.api.preparePhotoCalls).toHaveLength(1);
  });

  it("removes the old project's blobs", async () => {
    const world = createWorld();
    const store = world.newStore();
    const old = await putGatedProject(world.images);
    store.setState({ project: old });
    await store.getState().choosePhoto(jpeg());
    expect(world.images.keys()).toEqual([store.getState().project.photoUrl]);
  });

  it("keeps the project when the call fails", async () => {
    const world = createWorld({
      preparePhoto: () =>
        Promise.resolve({ ok: false, code: "photo_too_large" }),
    });
    const store = world.newStore();
    const old = await putGatedProject(world.images);
    store.setState({ project: old });
    await store.getState().choosePhoto(jpeg());
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "photo_too_large",
    });
    expect(store.getState().project).toBe(old);
    expect(world.images.keys()).toHaveLength(2);
  });

  it("keeps the project and says storage when the browser cannot store the photo", async () => {
    const world = createWorld();
    const store = world.newStore();
    const before = store.getState().project;
    world.images.failNextPut();
    await store.getState().choosePhoto(jpeg());
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "storage",
    });
    expect(store.getState().project).toBe(before);
  });

  it("carries the seconds of a rate limit into the activity", async () => {
    const world = createWorld({
      preparePhoto: () =>
        Promise.resolve({
          ok: false,
          code: "rate_limited",
          retryAfterSeconds: 120,
        }),
    });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "rate_limited",
      retryAfterSeconds: 120,
    });
  });

  it("shows running while the photo is prepared", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const world = createWorld({ preparePhoto: () => answer.promise });
    const store = world.newStore();
    const pending = store.getState().choosePhoto(jpeg());
    expect(store.getState().photoActivity.status).toBe("running");
    answer.resolve({ ok: true, value: pngBlob() });
    await pending;
    expect(store.getState().photoActivity.status).toBe("idle");
  });
});

describe("wall store: frame and detection", () => {
  it("ignores a frame without a photo", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().commitRegion(REGION);
    expect(store.getState().project.region).toBeNull();
    expect(world.api.detectCalls).toHaveLength(0);
  });

  it("sets the frame, detects and stores the entries as kept", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const { project, detectionActivity } = store.getState();
    expect(project.region).toEqual(REGION);
    expect(detectionActivity.status).toBe("done");
    expect(
      project.detected.map(({ type, x, width, keep }) => ({
        type,
        x,
        width,
        keep,
      })),
    ).toEqual(FAKE_DETECTED.map((entry) => ({ ...entry, keep: true })));
    expect(new Set(project.detected.map((entry) => entry.id)).size).toBe(2);
    expect(world.api.detectCalls[0]?.region).toEqual(REGION);
    expect(ProjectSchema.safeParse(project).success).toBe(true);
  });

  it("sends only the last of several quick frame changes to detection", async () => {
    vi.useFakeTimers();
    try {
      const world = createWorld();
      const store = world.newStore("id", 1200);
      await store.getState().choosePhoto(jpeg());
      const first = store.getState().commitRegion(REGION);
      await vi.advanceTimersByTimeAsync(600);
      expect(store.getState().detectionActivity.status).toBe("running");
      const moved = { ...REGION, x: REGION.x + 0.01 };
      const second = store.getState().commitRegion(moved);
      await vi.advanceTimersByTimeAsync(1200);
      await Promise.all([first, second]);
      expect(world.api.detectCalls).toHaveLength(1);
      expect(world.api.detectCalls[0]?.region).toEqual(moved);
      expect(store.getState().detectionActivity.status).toBe("done");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sanitises what the server answered", async () => {
    const world = createWorld({
      detect: () =>
        Promise.resolve({
          ok: true,
          value: [{ type: "rail", x: 1.4, width: -1 }],
        }),
    });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    expect(ProjectSchema.safeParse(store.getState().project).success).toBe(
      true,
    );
    expect(store.getState().project.detected).toHaveLength(1);
  });

  it("keeps the frame and the old list when detection fails, and retries", async () => {
    let fail = true;
    const world = createWorld({
      detect: () =>
        Promise.resolve(
          fail
            ? { ok: false, code: "model_timeout" }
            : { ok: true, value: FAKE_DETECTED },
        ),
    });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    expect(store.getState().detectionActivity).toEqual({
      status: "failed",
      code: "model_timeout",
    });
    expect(store.getState().project.region).toEqual(REGION);
    expect(store.getState().project.detected).toEqual([]);
    fail = false;
    await store.getState().runDetection();
    expect(store.getState().detectionActivity.status).toBe("done");
    expect(store.getState().project.detected).toHaveLength(2);
  });

  it("lets the latest detection win and ignores the answer of an aborted one", async () => {
    const answers: ReturnType<
      typeof deferred<ApiResult<readonly DetectedDraft[]>>
    >[] = [];
    const calls: DetectCall[] = [];
    const world = createWorld({
      detect: (call) => {
        calls.push(call);
        const answer = deferred<ApiResult<readonly DetectedDraft[]>>();
        answers.push(answer);
        return answer.promise;
      },
    });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    const first = store.getState().commitRegion(REGION);
    await Promise.resolve();
    await Promise.resolve();
    const second = store.getState().commitRegion({ ...REGION, width: 0.3 });
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.signal?.aborted).toBe(true);
    // The aborted run answers late, and with a perfectly good list.
    answers[0]?.resolve({
      ok: true,
      value: [{ type: "table", x: 0.5, width: 0.1 }],
    });
    answers[1]?.resolve({
      ok: true,
      value: [{ type: "rail", x: 0.1, width: 0.2 }],
    });
    await Promise.all([first, second]);
    const { project, detectionActivity } = store.getState();
    expect(project.detected.map((entry) => entry.type)).toEqual(["rail"]);
    expect(project.region?.width).toBe(0.3);
    expect(detectionActivity.status).toBe("done");
  });

  it("drops the old detection when the frame changes", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const before = store.getState().project.detected.map((entry) => entry.id);
    await store.getState().commitRegion({ ...REGION, height: 0.4 });
    const after = store.getState().project.detected.map((entry) => entry.id);
    expect(world.api.detectCalls).toHaveLength(2);
    expect(after).toHaveLength(2);
    expect(after.some((id) => before.includes(id))).toBe(false);
  });

  it("refuses frame, detection and keep once the area is cleared", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    store.getState().confirmEmpty();
    const locked = store.getState().project;
    await store.getState().commitRegion({ ...REGION, width: 0.3 });
    await store.getState().runDetection();
    store.getState().toggleKeep(locked.detected[0]?.id ?? "", false);
    expect(store.getState().project).toBe(locked);
    expect(world.api.detectCalls).toHaveLength(1);
  });

  it("toggles the keep flag of an entry", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const id = store.getState().project.detected[0]?.id ?? "";
    store.getState().toggleKeep(id, false);
    expect(store.getState().project.detected[0]?.keep).toBe(false);
    store.getState().toggleKeep(id, true);
    expect(store.getState().project.detected[0]?.keep).toBe(true);
  });
});

describe("wall store: clearing", () => {
  const framed = async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    return { world, store };
  };

  it("does nothing without photo and frame", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().clearRegion();
    expect(world.api.clearCalls).toHaveLength(0);
    expect(store.getState().clearingActivity.status).toBe("idle");
  });

  it("sends the photo, frame and entries, then stores the cleared photo", async () => {
    const { world, store } = await framed();
    store
      .getState()
      .toggleKeep(store.getState().project.detected[1]?.id ?? "", false);
    await store.getState().clearRegion();
    const { project, clearingActivity } = store.getState();
    expect(clearingActivity.status).toBe("idle");
    expect(project.clearedPhotoUrl).toMatch(/^idb:/);
    expect(project.clearedPhotoUrl).not.toBe(project.photoUrl);
    const call = world.api.clearCalls[0];
    expect(call?.region).toEqual(REGION);
    expect(call?.detected.map((entry) => entry.keep)).toEqual([true, false]);
    expect(await call?.photo.text()).toBe("working");
    const blob = await world.images.get(project.clearedPhotoUrl ?? "");
    expect(await blob?.text()).toBe("cleared");
    store.getState().next();
    expect(store.getState().step).toBe(2);
  });

  it("shows running while the call lasts", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const world = createWorld({ clear: () => answer.promise });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const pending = store.getState().clearRegion();
    await Promise.resolve();
    expect(store.getState().clearingActivity.status).toBe("running");
    // A second press and a new frame are refused while it runs.
    await store.getState().clearRegion();
    await store.getState().commitRegion({ ...REGION, width: 0.3 });
    expect(world.api.clearCalls).toHaveLength(1);
    expect(store.getState().project.region).toEqual(REGION);
    answer.resolve({ ok: true, value: pngBlob("cleared") });
    await pending;
    expect(store.getState().project.clearedPhotoUrl).not.toBeNull();
  });

  it("refuses the list and a new detection while it runs", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const world = createWorld({ clear: () => answer.promise });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const pending = store.getState().clearRegion();
    await Promise.resolve();
    const before = store.getState().project;
    store.getState().toggleKeep(before.detected[0]?.id ?? "", false);
    await store.getState().runDetection();
    expect(store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(1);
    expect(store.getState().detectionActivity.status).toBe("done");
    answer.resolve({ ok: true, value: pngBlob("cleared") });
    await pending;
    expect(
      world.api.clearCalls[0]?.detected.map((entry) => entry.keep),
    ).toEqual([true, true]);
    expect(
      store.getState().project.detected.map((entry) => entry.keep),
    ).toEqual([true, true]);
  });

  it("loses nothing when the call fails", async () => {
    let fail = true;
    const world = createWorld({
      clear: () =>
        Promise.resolve(
          fail
            ? { ok: false, code: "content_rejected" }
            : { ok: true, value: pngBlob("cleared") },
        ),
    });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const before = store.getState().project;
    await store.getState().clearRegion();
    expect(store.getState().clearingActivity).toEqual({
      status: "failed",
      code: "content_rejected",
    });
    expect(store.getState().project).toBe(before);
    fail = false;
    await store.getState().clearRegion();
    expect(store.getState().clearingActivity.status).toBe("idle");
    expect(store.getState().project.clearedPhotoUrl).not.toBeNull();
  });

  it("says storage and keeps the project when the cleared photo cannot be stored", async () => {
    const { world, store } = await framed();
    const before = store.getState().project;
    world.images.failNextPut();
    await store.getState().clearRegion();
    expect(store.getState().clearingActivity).toEqual({
      status: "failed",
      code: "storage",
    });
    expect(store.getState().project).toBe(before);
  });

  it("drops the answer of a clearing that a new photo overtook", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const world = createWorld({ clear: () => answer.promise });
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const pending = store.getState().clearRegion();
    await Promise.resolve();
    await Promise.resolve();
    await store.getState().choosePhoto(jpeg());
    answer.resolve({ ok: true, value: pngBlob("late") });
    await pending;
    expect(store.getState().project.clearedPhotoUrl).toBeNull();
    expect(store.getState().clearingActivity.status).toBe("idle");
    expect(world.images.keys()).toHaveLength(1);
  });

  it("confirmEmpty makes the photo the cleared photo without a call", async () => {
    const { world, store } = await framed();
    store.getState().confirmEmpty();
    const { project } = store.getState();
    expect(project.clearedPhotoUrl).toBe(project.photoUrl);
    expect(world.api.clearCalls).toHaveLength(0);
  });

  it("resetCleared removes the cleared blob but never the photo", async () => {
    const { world, store } = await framed();
    await store.getState().clearRegion();
    const cleared = store.getState().project.clearedPhotoUrl ?? "";
    store.getState().resetCleared();
    expect(store.getState().project.clearedPhotoUrl).toBeNull();
    await Promise.resolve();
    expect(world.images.blobs.has(cleared)).toBe(false);
    store.getState().confirmEmpty();
    store.getState().resetCleared();
    expect(
      world.images.blobs.has(store.getState().project.photoUrl ?? ""),
    ).toBe(true);
  });

  it("stores the width in metres, or removes it", async () => {
    const { store } = await framed();
    store.getState().setWidthMeters(3.2);
    expect(store.getState().project.regionWidthMeters).toBe(3.2);
    store.getState().setWidthMeters(undefined);
    expect(store.getState().project.regionWidthMeters).toBeUndefined();
  });
});

describe("wall store: reload and missing blobs", () => {
  it("a second store sees photo, frame, list and cleared photo", async () => {
    const world = createWorld();
    const first = world.newStore();
    await first.getState().choosePhoto(jpeg());
    await first.getState().commitRegion(REGION);
    await first.getState().clearRegion();
    first.getState().next();
    const second = world.newStore("again");
    expect(second.getState().step).toBe(2);
    expect(second.getState().project).toEqual(first.getState().project);
    expect(second.getState().project.detected).toHaveLength(2);
    expect(second.getState().detectionActivity.status).toBe("idle");
  });

  it("a missing photo starts a fresh project, a stale key changes nothing", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store.getState().commitRegion(REGION);
    const project = store.getState().project;
    store.getState().photoMissing("idb:other");
    expect(store.getState().project).toBe(project);
    store.getState().photoMissing(project.photoUrl ?? "");
    expect(store.getState().project.photoUrl).toBeNull();
    expect(store.getState().project.id).not.toBe(project.id);
    expect(store.getState().step).toBe(1);
  });

  it("a missing cleared photo is reset and the step cut", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images);
    persist(world, { step: 2, project });
    const store = world.newStore();
    store.getState().clearedMissing("idb:other");
    expect(store.getState().step).toBe(2);
    store.getState().clearedMissing(project.clearedPhotoUrl ?? "");
    expect(store.getState().project.clearedPhotoUrl).toBeNull();
    expect(store.getState().project.photoUrl).toBe(project.photoUrl);
    expect(store.getState().step).toBe(1);
  });

  it("detection says storage when the photo blob is gone", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    world.images.blobs.clear();
    await store.getState().commitRegion(REGION);
    expect(store.getState().detectionActivity).toEqual({
      status: "failed",
      code: "storage",
    });
  });
});
