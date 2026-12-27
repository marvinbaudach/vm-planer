import {
  confirmRegionEmpty,
  createProject,
  maxReachableStep,
  resetCleared,
  setCleared,
  setDetected,
  setDetectedKeep,
  setRegion,
  setRegionWidthMeters,
  setRemoveUnlisted,
  startProject,
  type Fixture,
  type Project,
  versionKeys,
} from "@vm-planner/wall";
import type { ApiResult } from "./api.ts";
import { EMPTY_HISTORY } from "./history.ts";
import { projectKeys } from "./images/project-keys.ts";
import {
  loadBrowserSample,
  sampleFailureCode,
  withSampleFixtures,
  type Sample,
} from "./sample.ts";
import {
  IDLE,
  type Failure,
  type Notice,
  type Step,
  type WallState,
  type WallStoreOptions,
} from "./store-types.ts";

type Set = (
  partial: Partial<WallState> | ((state: WallState) => Partial<WallState>),
) => void;
type Get = () => WallState;

type Step1Actions = Pick<
  WallState,
  | "choosePhoto"
  | "loadSample"
  | "commitRegion"
  | "runDetection"
  | "toggleKeep"
  | "setRemoveUnlisted"
  | "clearRegion"
  | "cancelClear"
  | "confirmEmpty"
  | "resetCleared"
  | "startOver"
  | "setWidthMeters"
  | "photoMissing"
  | "clearedMissing"
>;

const ACCEPTED_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
]);

/** The step cut back to what the project allows. */
export function cutStep(step: Step, project: Project): Step {
  return Math.min(step, maxReachableStep(project)) as Step;
}

/** The products on the fixture, one entry per placement. */
export const productsOn = (fixture: Fixture): readonly string[] =>
  fixture.slots.flatMap((slot) => (slot === null ? [] : [slot.productId]));

/** The products on the detected-origin fixtures: what a new frame or a new detection drops. */
const productsOnDetected = (project: Project): readonly string[] =>
  project.fixtures.flatMap((fixture) =>
    fixture.origin === "detected" ? productsOn(fixture) : [],
  );

/** The notice for pieces that went with the detected fixtures, or none when there were none. */
const goneNotice = (
  productIds: readonly string[],
  cause: "frame" | "redetected",
): Notice | null =>
  productIds.length === 0 ? null : { kind: "fixtureGone", productIds, cause };

/** A function, not a property read: TypeScript would narrow `signal.aborted` across awaits. */
const isStale = (run: AbortController): boolean => run.signal.aborted;

const failure = (
  result: Extract<ApiResult<unknown>, { ok: false }>,
): Failure =>
  result.retryAfterSeconds === undefined
    ? { status: "failed", code: result.code }
    : {
        status: "failed",
        code: result.code,
        retryAfterSeconds: result.retryAfterSeconds,
      };

/**
 * The actions of step 1. A call that is aborted or replaced never writes its answer: every
 * long-running action keeps its own `AbortController` and checks it after each await.
 */
export function createStep1Actions(
  options: WallStoreOptions,
  set: Set,
  get: Get,
  /** Stops a running render: replacing the project must not let its result in. */
  abortRender: () => void,
  /** Likewise for the promo video. */
  abortVideo: () => void,
  /** Likewise for the check of a render. */
  abortCheck: () => void,
  /** The step change of the page: leaving step 1 forwards adopts the detected list. */
  moveTo: (step: Step) => void,
): Step1Actions {
  const { api, images, newId } = options;
  let detectionRun: AbortController | null = null;
  let clearingRun: AbortController | null = null;

  /** Writes the project; the notice of an earlier change is cleared, the next one may set its own. */
  const setProject = (project: Project, notice: Notice | null = null): void => {
    set((state) => ({
      project,
      step: cutStep(state.step, project),
      notice,
      // Other fixtures are not an edit of step 2: undo would bring back the old ones.
      ...(project.fixtures === state.project.fixtures
        ? {}
        : { history: EMPTY_HISTORY }),
    }));
  };

  /**
   * The notice of a frame change, kept while its detection runs: the result and a further frame
   * change must not wipe it before it was read. Any other write has cleared it already.
   */
  const frameNotice = (): Notice | null => {
    const { notice } = get();
    return notice?.kind === "fixtureGone" && notice.cause === "frame"
      ? notice
      : null;
  };

  const abortRuns = (): void => {
    detectionRun?.abort();
    clearingRun?.abort();
    abortRender();
    abortVideo();
    abortCheck();
    detectionRun = null;
    clearingRun = null;
  };

  /** Removes the blobs of a project; a failing store leaves them behind, nothing else. */
  const removeBlobs = async (project: Project): Promise<void> => {
    const keys = new Set(projectKeys(project));
    await Promise.allSettled([...keys].map((key) => images.remove(key)));
  };

  const startFresh = (photoUrl: string | null): void => {
    abortRuns();
    set({
      step: 1,
      project:
        photoUrl === null
          ? createProject(newId())
          : startProject(newId(), photoUrl),
      photoActivity: IDLE,
      detectionActivity: IDLE,
      clearingActivity: IDLE,
      renderActivity: IDLE,
      videoActivity: IDLE,
      checkActivity: IDLE,
      checkingVersionId: null,
      arrangeActivity: IDLE,
      renderNote: "",
      shownVersionId: null,
      revealVersionId: null,
      selection: null,
      draft: null,
      notice: null,
      history: EMPTY_HISTORY,
    });
  };

  /**
   * The project without its render versions: they were made from a cleared photo that is gone.
   * Stops a running render, promo video and check, forgets the shown version and removes the version
   * images and clips.
   */
  const dropRenders = (project: Project): Project => {
    abortRender();
    abortVideo();
    abortCheck();
    set({
      renderActivity: IDLE,
      videoActivity: IDLE,
      checkActivity: IDLE,
      checkingVersionId: null,
      shownVersionId: null,
      revealVersionId: null,
    });
    void Promise.allSettled(
      project.versions.flatMap(versionKeys).map((key) => images.remove(key)),
    );
    return { ...project, versions: [] };
  };

  const readPhoto = async (project: Project): Promise<Blob | undefined> => {
    if (project.photoUrl === null) {
      return undefined;
    }
    try {
      return await images.get(project.photoUrl);
    } catch {
      return undefined;
    }
  };

  /** Detects the fixtures of the region; `delayMs` lets a newer call replace this one first. */
  const runDetection = async (delayMs = 0): Promise<void> => {
    const { project, clearingActivity } = get();
    if (
      project.photoUrl === null ||
      project.region === null ||
      project.clearedPhotoUrl !== null ||
      clearingActivity.status === "running"
    ) {
      return;
    }
    detectionRun?.abort();
    const run = new AbortController();
    detectionRun = run;
    set({ detectionActivity: { status: "running" } });
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (isStale(run)) {
        return;
      }
    }
    const photo = await readPhoto(project);
    if (isStale(run)) {
      return;
    }
    if (photo === undefined) {
      detectionRun = null;
      set({ detectionActivity: { status: "failed", code: "storage" } });
      return;
    }
    const result = await api.detect(photo, project.region, run.signal);
    if (isStale(run)) {
      return;
    }
    detectionRun = null;
    if (!result.ok) {
      set({ detectionActivity: failure(result) });
      return;
    }
    set({ detectionActivity: { status: "done" } });
    const before = get().project;
    setProject(
      setDetected(before, result.value, newId),
      goneNotice(productsOnDetected(before), "redetected") ?? frameNotice(),
    );
  };

  return {
    choosePhoto: async (file) => {
      set({ photoFailedFromSample: false });
      if (!ACCEPTED_TYPES.has(file.type)) {
        set({ photoActivity: { status: "failed", code: "unsupported_photo" } });
        return;
      }
      set({ photoActivity: { status: "running" } });
      const prepared = await api.preparePhoto(file);
      if (!prepared.ok) {
        set({ photoActivity: failure(prepared) });
        return;
      }
      let key: string;
      try {
        key = await images.put(prepared.value);
      } catch {
        set({ photoActivity: { status: "failed", code: "storage" } });
        return;
      }
      const previous = get().project;
      startFresh(key);
      await removeBlobs(previous);
    },

    loadSample: async () => {
      if (get().photoActivity.status === "running") {
        return;
      }
      set({
        photoActivity: { status: "running" },
        photoFailedFromSample: true,
      });
      let sample: Sample;
      try {
        sample = await (options.loadSample ?? loadBrowserSample)();
      } catch (error) {
        set({
          photoActivity: { status: "failed", code: sampleFailureCode(error) },
        });
        return;
      }
      let key: string;
      try {
        key = await images.put(sample.photo);
      } catch {
        set({ photoActivity: { status: "failed", code: "storage" } });
        return;
      }
      const previous = get().project;
      startFresh(key);
      // No `commitRegion`: the frame and the fixtures are given, so no detection is started.
      const stocked = withSampleFixtures(
        setDetected(
          setRegion(get().project, sample.region),
          sample.detected,
          newId,
        ),
        sample.added,
        newId,
      );
      setProject(
        confirmRegionEmpty({
          ...stocked,
          sampleAdded: stocked.fixtures.filter(
            ({ origin }) => origin === "added",
          ),
          ...(sample.sign === undefined ? {} : { sign: sample.sign }),
        }),
      );
      moveTo(2);
      await removeBlobs(previous);
    },

    commitRegion: async (region) => {
      const { project, clearingActivity } = get();
      if (
        project.photoUrl === null ||
        project.clearedPhotoUrl !== null ||
        clearingActivity.status === "running"
      ) {
        return;
      }
      const next = setRegion(project, region);
      if (next === project) {
        return;
      }
      setProject(
        next,
        goneNotice(productsOnDetected(project), "frame") ?? frameNotice(),
      );
      await runDetection(options.detectDelayMs ?? 0);
    },

    runDetection: () => runDetection(),

    toggleKeep: (id, keep) => {
      const { project, clearingActivity } = get();
      if (
        project.clearedPhotoUrl === null &&
        clearingActivity.status !== "running"
      ) {
        const next = setDetectedKeep(project, id, keep);
        const gone = project.fixtures.find((fixture) => fixture.id === id);
        const lost =
          next === project || gone === undefined || keep
            ? []
            : productsOn(gone);
        setProject(
          next,
          lost.length === 0
            ? null
            : { kind: "fixtureGone", productIds: lost, cause: "unkept" },
        );
      }
    },

    setRemoveUnlisted: (value) => {
      const { project, clearingActivity } = get();
      if (clearingActivity.status !== "running") {
        setProject(setRemoveUnlisted(project, value));
      }
    },

    clearRegion: async () => {
      const { project, clearingActivity, detectionActivity } = get();
      if (
        project.photoUrl === null ||
        project.region === null ||
        project.clearedPhotoUrl !== null ||
        clearingActivity.status === "running" ||
        detectionActivity.status === "running"
      ) {
        return;
      }
      const run = new AbortController();
      clearingRun = run;
      set({ clearingActivity: { status: "running" } });
      const photo = await readPhoto(project);
      if (isStale(run)) {
        return;
      }
      if (photo === undefined) {
        clearingRun = null;
        set({ clearingActivity: { status: "failed", code: "storage" } });
        return;
      }
      const result = await api.clear(
        photo,
        project.region,
        project.detected,
        project.removeUnlisted,
        run.signal,
      );
      if (isStale(run)) {
        return;
      }
      if (!result.ok) {
        clearingRun = null;
        set({ clearingActivity: failure(result) });
        return;
      }
      let key: string;
      try {
        key = await images.put(result.value);
      } catch {
        if (isStale(run)) {
          return;
        }
        clearingRun = null;
        set({ clearingActivity: { status: "failed", code: "storage" } });
        return;
      }
      if (isStale(run)) {
        await images.remove(key).catch(() => undefined);
        return;
      }
      clearingRun = null;
      set({ clearingActivity: IDLE });
      setProject(setCleared(get().project, key));
    },

    cancelClear: () => {
      if (clearingRun !== null) {
        clearingRun.abort();
        clearingRun = null;
        set({ clearingActivity: IDLE });
      }
    },

    confirmEmpty: () => {
      if (get().detectionActivity.status !== "running") {
        setProject(confirmRegionEmpty(get().project));
      }
    },

    resetCleared: () => {
      const { project } = get();
      const next = resetCleared(project);
      if (next === project) {
        return;
      }
      setProject(dropRenders(next));
      set({ clearingActivity: IDLE });
      if (
        project.clearedPhotoUrl !== null &&
        project.clearedPhotoUrl !== project.photoUrl
      ) {
        void images.remove(project.clearedPhotoUrl).catch(() => undefined);
      }
    },

    setWidthMeters: (value) => {
      setProject(setRegionWidthMeters(get().project, value));
    },

    startOver: () => {
      const { project } = get();
      startFresh(null);
      void removeBlobs(project);
    },

    photoMissing: (key) => {
      const { project } = get();
      if (project.photoUrl === key) {
        startFresh(null);
        void removeBlobs(project);
      }
    },

    clearedMissing: (key) => {
      const { project } = get();
      if (project.clearedPhotoUrl === key) {
        setProject(dropRenders(resetCleared(project)));
        set({ clearingActivity: IDLE });
      }
    },
  };
}
