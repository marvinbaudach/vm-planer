import {
  COLLECTIONS,
  MAX_WALL_GUIDELINE_CHARS,
  ProjectSchema,
  adoptDetected,
  createProject,
  maxReachableStep,
} from "@vm-planner/wall";
import { z } from "zod";
import { createStore, type StoreApi } from "zustand/vanilla";
import { createJSONStorage, persist } from "zustand/middleware";
import { EMPTY_HISTORY } from "./history.ts";
import { createArrangeActions } from "./store-arrange.ts";
import { createCheckActions } from "./store-check.ts";
import { createStep1Actions, cutStep } from "./store-step1.ts";
import { createStep2Actions } from "./store-step2.ts";
import { createStep3Actions } from "./store-step3.ts";
import {
  IDLE,
  StepSchema,
  type Step,
  type WallState,
  type WallStoreOptions,
} from "./store-types.ts";

export { StepSchema } from "./store-types.ts";
export { resolveSelection } from "./store-step2.ts";
export type {
  Activity,
  DetectionActivity,
  Failure,
  Notice,
  Selection,
  Step,
  WallState,
  WallStoreOptions,
} from "./store-types.ts";

export const STORAGE_KEY = "wall-configurator";
const STORAGE_VERSION = 1;
const FIRST_STEP = 1;
const LAST_STEP = 3;

const PersistedSchema = z.object({
  step: StepSchema,
  project: ProjectSchema,
  // A state stored before the guideline existed, or with a broken one, keeps its project. A text
  // that equals any collection's example is the example, not the user's: it reads as `null`.
  guideline: z
    .string()
    .max(MAX_WALL_GUIDELINE_CHARS)
    .nullable()
    .default(null)
    .catch(null)
    .transform((text) =>
      COLLECTIONS.some(
        ({ guideline, en }) => guideline === text || en.guideline === text,
      )
        ? null
        : text,
    ),
});

const clampStep = (value: number): Step =>
  Math.min(Math.max(value, FIRST_STEP), LAST_STEP) as Step;

/**
 * The wall configurator's one store. The step, the project and the guideline are persisted; a stored
 * value that does not parse is ignored and the fresh state stays, and a stored step beyond
 * what the project allows is cut back. Activities and the image blobs are not part of it.
 */
export function createWallStore(
  options: WallStoreOptions,
): StoreApi<WallState> {
  return createStore<WallState>()(
    persist(
      (set, get) => {
        /** Steps beyond `maxReachableStep` are refused; leaving step 1 forwards adopts the list. */
        const moveTo = (target: Step): void => {
          const { step, project } = get();
          if (target === step || target > maxReachableStep(project)) {
            return;
          }
          const adopted =
            step === FIRST_STEP ? adoptDetected(project) : project;
          set({
            step: target,
            project: adopted,
            notice: null,
            draft: null,
            // The failure is seen once step 3 is shown, as a landed render's reveal is played there.
            ...(target === LAST_STEP ? { failureUnseen: false } : {}),
            // A new list of fixtures is not an edit of step 2: undo would bring back the old one.
            ...(adopted === project ? {} : { history: EMPTY_HISTORY }),
          });
        };
        const check = createCheckActions(options, set, get);
        const step3 = createStep3Actions(
          options,
          set,
          get,
          check.abortCheckOfGoneVersion,
        );
        return {
          step: FIRST_STEP,
          project: createProject(options.newId()),
          photoActivity: IDLE,
          photoFailedFromSample: false,
          detectionActivity: IDLE,
          clearingActivity: IDLE,
          renderActivity: IDLE,
          videoActivity: IDLE,
          checkActivity: IDLE,
          checkingVersionId: null,
          arrangeActivity: IDLE,
          renderNote: "",
          guideline: null,
          shownVersionId: null,
          revealVersionId: null,
          failureUnseen: false,
          selection: null,
          draft: null,
          notice: null,
          history: EMPTY_HISTORY,
          arrangeLandings: 0,
          goToStep: moveTo,
          next: () => {
            moveTo(clampStep(get().step + 1));
          },
          back: () => {
            moveTo(clampStep(get().step - 1));
          },
          ...createStep1Actions(
            options,
            set,
            get,
            step3.abortRender,
            step3.abortVideo,
            check.abortCheck,
            moveTo,
          ),
          ...createStep2Actions(options, set, get),
          ...createArrangeActions(options, set, get),
          render: step3.render,
          cancelRender: step3.cancelRender,
          checkVersion: check.checkVersion,
          setRenderNote: step3.setRenderNote,
          adoptSetup: step3.adoptSetup,
          makeVideo: step3.makeVideo,
          cancelVideo: step3.cancelVideo,
          showVersion: step3.showVersion,
          revealDone: step3.revealDone,
          versionMissing: step3.versionMissing,
        };
      },
      {
        name: STORAGE_KEY,
        version: STORAGE_VERSION,
        storage: createJSONStorage(options.storage),
        partialize: (state) => ({
          step: state.step,
          project: state.project,
          guideline: state.guideline,
        }),
        merge: (persisted, current) => {
          const parsed = PersistedSchema.safeParse(persisted);
          return parsed.success
            ? {
                ...current,
                ...parsed.data,
                step: cutStep(parsed.data.step, parsed.data.project),
              }
            : current;
        },
      },
    ),
  );
}
