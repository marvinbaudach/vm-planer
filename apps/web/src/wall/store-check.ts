import {
  plainImageKey,
  setVersionCheck,
  versionCollectionOf,
  type RenderVersion,
} from "@vm-planner/wall";
import { failure } from "./store-step3.ts";
import {
  IDLE,
  type Failure,
  type WallState,
  type WallStoreOptions,
} from "./store-types.ts";

type Set = (partial: Partial<WallState>) => void;
type Get = () => WallState;

type CheckActions = Pick<WallState, "checkVersion"> & {
  /** Aborts the running check without touching the state; the caller resets the state. */
  readonly abortCheck: () => void;
  /** Stops the running check when its version is no longer on the list. */
  readonly abortCheckOfGoneVersion: () => void;
};

/** A function, not a property read: TypeScript would narrow `signal.aborted` across awaits. */
const isStale = (run: AbortController): boolean => run.signal.aborted;

/**
 * The check of a render against its plan. One at a time: a
 * new check aborts the running one, and an aborted check never writes its answer. A failed check
 * changes nothing but `checkActivity`; the version stays as it was.
 */
export function createCheckActions(
  options: WallStoreOptions,
  set: Set,
  get: Get,
): CheckActions {
  const { api, images, prepareRender } = options;
  let checkRun: AbortController | null = null;

  const abortCheck = (): void => {
    checkRun?.abort();
    checkRun = null;
  };

  const read = async (key: string | null): Promise<Blob | undefined> => {
    if (key === null) {
      return undefined;
    }
    try {
      return await images.get(key);
    } catch {
      return undefined;
    }
  };

  const abortCheckOfGoneVersion = (): void => {
    const { checkingVersionId, project } = get();
    if (
      checkRun !== null &&
      !project.versions.some(({ id }) => id === checkingVersionId)
    ) {
      abortCheck();
      set({ checkActivity: IDLE, checkingVersionId: null });
    }
  };

  return {
    abortCheck,
    abortCheckOfGoneVersion,

    checkVersion: async (versionId) => {
      const { project } = get();
      const version: RenderVersion | undefined = project.versions.find(
        ({ id }) => id === versionId,
      );
      const { region } = project;
      if (version === undefined || region === null) {
        return;
      }
      abortCheck();
      const run = new AbortController();
      checkRun = run;
      set({
        checkActivity: { status: "running" },
        checkingVersionId: versionId,
      });
      const fail = (activity: Failure): void => {
        checkRun = null;
        set({ checkActivity: activity, checkingVersionId: versionId });
      };
      const { fixtures, light } = version.snapshot;
      const [picture, photo] = await Promise.all([
        read(plainImageKey(version)),
        read(project.clearedPhotoUrl),
      ]);
      if (isStale(run)) {
        return;
      }
      if (picture === undefined || photo === undefined) {
        fail({ status: "failed", code: "storage" });
        return;
      }
      // The brand the picture was rendered for: its mannequin figure and its standards go together.
      const collection = versionCollectionOf(version.snapshot, project);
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
      const result = await api.checkRender(
        {
          picture,
          sketch: inputs.sketch,
          region,
          light,
          arrangement: inputs.arrangement,
          collection: collectionId,
        },
        run.signal,
      );
      if (isStale(run)) {
        return;
      }
      if (!result.ok) {
        fail(failure(result));
        return;
      }
      checkRun = null;
      // The project as it is now: a render may have landed while the check ran.
      set({
        project: setVersionCheck(get().project, versionId, result.value),
        checkActivity: IDLE,
        checkingVersionId: null,
      });
    },
  };
}
