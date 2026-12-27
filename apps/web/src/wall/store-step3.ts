import {
  addVersion,
  correctionsOf,
  foregroundOf,
  adoptSetupRender,
  isSetupVersion,
  removeVersionImage,
  renderKind,
  setVersionVideo,
  versionCollectionOf,
  versionKeys,
  plainImageKey,
  versionSignOf,
  type Project,
  type RenderVersion,
} from "@vm-planner/wall";
import type { ApiResult, RenderRequest } from "./api.ts";
import { EMPTY_HISTORY } from "./history.ts";
import { projectKeys } from "./images/project-keys.ts";
import {
  IDLE,
  MAX_RENDER_NOTE_CHARS,
  type Activity,
  type Failure,
  type WallState,
  type WallStoreOptions,
} from "./store-types.ts";

type Set = (partial: Partial<WallState>) => void;
type Get = () => WallState;

type Step3Actions = Pick<
  WallState,
  | "render"
  | "cancelRender"
  | "setRenderNote"
  | "adoptSetup"
  | "makeVideo"
  | "cancelVideo"
  | "showVersion"
  | "revealDone"
  | "versionMissing"
> & {
  /** Aborts the running render without touching the state; the caller resets the state. */
  readonly abortRender: () => void;
  /** Aborts the running promo video, likewise. */
  readonly abortVideo: () => void;
};

/** A function, not a property read: TypeScript would narrow `signal.aborted` across awaits. */
const isStale = (run: AbortController): boolean => run.signal.aborted;

export const failure = (
  result: Extract<ApiResult<unknown>, { ok: false }>,
): Failure =>
  result.retryAfterSeconds === undefined
    ? { status: "failed", code: result.code }
    : {
        status: "failed",
        code: result.code,
        retryAfterSeconds: result.retryAfterSeconds,
      };

/** A render of a checked version renders its snapshot, so the live arrangement need not hold a piece. */
const canRender = (state: WallState, correcting: boolean): boolean =>
  state.project.clearedPhotoUrl !== null &&
  state.project.region !== null &&
  (correcting || renderKind(state.project) !== null) &&
  state.renderActivity.status !== "running";

/**
 * The actions of step 3. Like step 1's, a render that is aborted never writes its answer; the
 * run is aborted by `cancelRender` and, through `abortRender`, when the project is replaced. The
 * promo video is the same, with its own run beside the render's (`cancelVideo`, `abortVideo`).
 */
export function createStep3Actions(
  options: WallStoreOptions,
  set: Set,
  get: Get,
  /** Stops a check whose version has left the list. */
  abortCheckOfGoneVersion: () => void,
): Step3Actions {
  const { api, images, newId, prepareRender, brandPicture } = options;
  let renderRun: AbortController | null = null;
  let videoRun: AbortController | null = null;
  let videoVersionId: string | null = null;

  const readCleared = async (project: Project): Promise<Blob | undefined> => {
    if (project.clearedPhotoUrl === null) {
      return undefined;
    }
    try {
      return await images.get(project.clearedPhotoUrl);
    } catch {
      return undefined;
    }
  };

  const forget = (versions: readonly RenderVersion[]): void => {
    versions.flatMap(versionKeys).forEach((key) => {
      void images.remove(key).catch(() => undefined);
    });
  };

  const abortRender = (): void => {
    renderRun?.abort();
    renderRun = null;
  };

  const abortVideo = (): void => {
    videoRun?.abort();
    videoRun = null;
    videoVersionId = null;
  };

  /** A clip is not wanted for a version that is off the list: stop the paid call at once. */
  const abortVideoOfGoneVersion = (): void => {
    if (
      videoRun !== null &&
      !get().project.versions.some(({ id }) => id === videoVersionId)
    ) {
      abortVideo();
      set({ videoActivity: IDLE });
    }
  };

  return {
    abortRender,
    abortVideo,

    render: async (renderOptions) => {
      const { project, renderNote } = get();
      // A corrected render belongs to the plan that was checked: its snapshot, not the live project.
      const corrected =
        renderOptions === undefined
          ? undefined
          : project.versions.find(({ id }) => id === renderOptions.correct);
      const corrections = correctionsOf(corrected?.check);
      if (
        renderOptions !== undefined &&
        (corrected === undefined || corrections.length === 0)
      ) {
        return;
      }
      if (!canRender(get(), corrected !== undefined)) {
        return;
      }
      const { region } = project;
      const { fixtures, light } = corrected?.snapshot ?? project;
      const sign =
        corrected === undefined
          ? versionSignOf(project)
          : corrected.snapshot.sign;
      if (region === null) {
        return;
      }
      const setup = corrected === undefined && renderKind(project) === "setup";
      const note = renderNote.trim();
      const run = new AbortController();
      renderRun = run;
      set({ renderActivity: { status: "running" } });
      const fail = (activity: Failure): void => {
        renderRun = null;
        // A failure that lands while step 3 is on screen is seen already.
        set({ renderActivity: activity, failureUnseen: get().step !== 3 });
      };
      const photo = await readCleared(project);
      if (isStale(run)) {
        return;
      }
      if (photo === undefined) {
        fail({ status: "failed", code: "storage" });
        return;
      }
      // The brand the render is made for: its mannequin figure and its standards go together.
      const collection = versionCollectionOf(corrected?.snapshot, project);
      const collectionId = collection.id;
      let inputs: Awaited<ReturnType<typeof prepareRender>>;
      try {
        inputs = await prepareRender({
          photo,
          region,
          fixtures,
          figure: collection.figure,
        });
      } catch {
        if (!isStale(run)) {
          fail({ status: "failed", code: "read" });
        }
        return;
      }
      if (isStale(run)) {
        return;
      }
      // A setup render has no products; it sends the arrangement so the prompt lists the furniture,
      // and the server picks its prompt by `setup`.
      const request: RenderRequest = {
        photo,
        sketch: inputs.sketch,
        region,
        light,
        ...(setup
          ? { refs: [], arrangement: inputs.arrangement, setup: true }
          : { refs: inputs.refs, arrangement: inputs.arrangement }),
        collection: collectionId,
        ...(corrected === undefined ? {} : { corrections }),
        ...(note === "" ? {} : { note }),
      };
      const result = await api.render(request, run.signal);
      if (isStale(run)) {
        return;
      }
      if (!result.ok) {
        fail(failure(result));
        return;
      }
      // The wordmark is set in after the route's answer; a failure there costs nothing but the
      // wordmark: the version is then stored plain, as a render without a sign is.
      let branded: Blob | undefined;
      if (sign !== undefined) {
        try {
          branded = await brandPicture({ picture: result.value, sign, region });
        } catch {
          branded = undefined;
        }
        if (isStale(run)) {
          return;
        }
      }
      let key: string;
      try {
        key = await images.put(branded ?? result.value);
      } catch {
        if (!isStale(run)) {
          fail({ status: "failed", code: "storage" });
        }
        return;
      }
      if (isStale(run)) {
        await images.remove(key).catch(() => undefined);
        return;
      }
      // The picture as the route made it, for the check and for «Übernehmen».
      let plainUrl: string | undefined;
      if (branded !== undefined) {
        try {
          plainUrl = await images.put(result.value);
        } catch {
          await images.remove(key).catch(() => undefined);
          if (!isStale(run)) {
            fail({ status: "failed", code: "storage" });
          }
          return;
        }
        if (isStale(run)) {
          await Promise.allSettled([
            images.remove(key),
            images.remove(plainUrl),
          ]);
          return;
        }
      }
      const version: RenderVersion = {
        id: newId(),
        createdAt: new Date().toISOString(),
        imageUrl: key,
        ...(plainUrl === undefined ? {} : { plainUrl }),
        ...(corrected === undefined ? {} : { corrected: true }),
        snapshot: {
          fixtures,
          light,
          ...(plainUrl === undefined || sign === undefined ? {} : { sign }),
          collectionId,
        },
      };
      const added = addVersion(get().project, version);
      renderRun = null;
      set({
        project: added.project,
        renderActivity: IDLE,
        shownVersionId: null,
        revealVersionId: version.id,
      });
      forget(added.dropped);
      abortVideoOfGoneVersion();
      abortCheckOfGoneVersion();
      // A setup render has no plan to check against.
      if (!isSetupVersion(version)) {
        void get().checkVersion(version.id);
      }
    },

    cancelRender: () => {
      if (renderRun !== null) {
        abortRender();
        set({ renderActivity: IDLE });
      }
    },

    setRenderNote: (text) => {
      set({ renderNote: text.slice(0, MAX_RENDER_NOTE_CHARS) });
    },

    adoptSetup: async (versionId) => {
      const start = get();
      const version = start.project.versions.find(({ id }) => id === versionId);
      if (
        version === undefined ||
        !isSetupVersion(version) ||
        start.renderActivity.status === "running"
      ) {
        return;
      }
      // A render started while the copy was made keeps its own status.
      const failStorage = (): void => {
        if (get().renderActivity.status !== "running") {
          set({ renderActivity: { status: "failed", code: "storage" } });
        }
      };
      // A copy under a new key: removing a version removes its key, the photo must outlive it.
      let key: string;
      try {
        const image = await images.get(plainImageKey(version));
        if (image === undefined) {
          failStorage();
          return;
        }
        key = await images.put(image);
      } catch {
        failStorage();
        return;
      }
      const { project } = get();
      const current = project.versions.find(({ id }) => id === versionId);
      if (current === undefined || get().renderActivity.status === "running") {
        await images.remove(key).catch(() => undefined);
        return;
      }
      abortRender();
      abortVideo();
      const adopted = adoptSetupRender(project, current, key);
      set({
        project: adopted,
        step: 2,
        renderActivity: IDLE,
        videoActivity: IDLE,
        // The hint belonged to the setup; the wall is stocked from here on.
        renderNote: "",
        shownVersionId: null,
        revealVersionId: null,
        selection: null,
        notice: null,
        history: EMPTY_HISTORY,
      });
      await Promise.allSettled(
        [...new Set(projectKeys(project))].map((old) => images.remove(old)),
      );
    },

    makeVideo: async (versionId) => {
      const { project, videoActivity } = get();
      const version = project.versions.find(({ id }) => id === versionId);
      if (
        version === undefined ||
        version.videoUrl !== undefined ||
        videoActivity.status === "running"
      ) {
        return;
      }
      const run = new AbortController();
      videoRun = run;
      videoVersionId = versionId;
      set({ videoActivity: { status: "running" } });
      // Stale: cancelled or the project replaced (the state is reset already), or the version
      // fell off the list meanwhile (a newer render, a missing image): the run ends quietly.
      const gone = (): boolean =>
        isStale(run) ||
        !get().project.versions.some(({ id }) => id === versionId);
      const finish = (activity: Activity): void => {
        if (videoRun === run) {
          videoRun = null;
          set({ videoActivity: activity });
        }
      };
      let image: Blob | undefined;
      try {
        image = await images.get(version.imageUrl);
      } catch {
        image = undefined;
      }
      if (gone()) {
        finish(IDLE);
        return;
      }
      if (image === undefined) {
        finish({ status: "failed", code: "storage" });
        return;
      }
      const result = await api.video(
        image,
        foregroundOf(version.snapshot.fixtures),
        run.signal,
      );
      if (gone()) {
        finish(IDLE);
        return;
      }
      if (!result.ok) {
        finish(failure(result));
        return;
      }
      let key: string;
      try {
        key = await images.put(result.value);
      } catch {
        finish(gone() ? IDLE : { status: "failed", code: "storage" });
        return;
      }
      if (gone()) {
        await images.remove(key).catch(() => undefined);
        finish(IDLE);
        return;
      }
      videoRun = null;
      // The project as it is now: a render may have landed while the clip was made.
      set({
        project: setVersionVideo(get().project, versionId, key),
        videoActivity: IDLE,
      });
    },

    cancelVideo: () => {
      if (videoRun !== null) {
        abortVideo();
        set({ videoActivity: IDLE });
      }
    },

    showVersion: (id) => {
      if (get().project.versions.some((version) => version.id === id)) {
        set({ shownVersionId: id, revealVersionId: null });
      }
    },

    revealDone: () => {
      if (get().revealVersionId !== null) {
        set({ revealVersionId: null });
      }
    },

    versionMissing: (key) => {
      const { project } = get();
      const next = removeVersionImage(project, key);
      if (next !== project) {
        set({ project: next, shownVersionId: null, revealVersionId: null });
        // The image is gone, the clip of that version is not wanted without it.
        forget(project.versions.filter((version) => version.imageUrl === key));
        abortVideoOfGoneVersion();
        abortCheckOfGoneVersion();
      }
    },
  };
}
