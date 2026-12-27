import {
  applyProposal,
  collectionOf,
  MAX_WALL_GUIDELINE_CHARS,
} from "@vm-planner/wall";
import type { Project } from "@vm-planner/wall";
import { resolveGuideline } from "./guideline.ts";
import { arrangementOf, record } from "./history.ts";
import { cutStep } from "./store-step1.ts";
import { failure } from "./store-step3.ts";
import { IDLE, type WallState, type WallStoreOptions } from "./store-types.ts";

type Set = (
  partial: Partial<WallState> | ((state: WallState) => Partial<WallState>),
) => void;
type Get = () => WallState;

type ArrangeActions = Pick<
  WallState,
  "setGuideline" | "arrange" | "cancelArrange"
>;

type Run = {
  readonly controller: AbortController;
  /** The project the answer is for; an answer for another one is dropped. */
  readonly projectId: string;
};

const hasSlots = (project: Project): boolean =>
  project.fixtures.some((fixture) => fixture.slots.length > 0);

const occupied = (project: Project): number =>
  project.fixtures.reduce(
    (total, fixture) =>
      total + fixture.slots.filter((slot) => slot !== null).length,
    0,
  );

/**
 * The stocking by the guideline. One run at a time; its answer is applied to the project it
 * was asked for and dropped when «Neu beginnen» or a new photo replaced that project meanwhile.
 */
export function createArrangeActions(
  options: WallStoreOptions,
  set: Set,
  get: Get,
): ArrangeActions {
  let current: Run | null = null;

  return {
    setGuideline: (text) => {
      const cut = text.slice(0, MAX_WALL_GUIDELINE_CHARS);
      // The active example is stored as `null`, so an untouched text follows the brand and the
      // page's language. The example of either language counts: a German text offered while the
      // page is English is still the example.
      const example = collectionOf(get().project);
      set({
        guideline:
          cut === example.guideline || cut === example.en.guideline
            ? null
            : cut,
      });
    },

    arrange: async () => {
      const { project, guideline, arrangeActivity } = get();
      if (arrangeActivity.status === "running" || !hasSlots(project)) {
        return;
      }
      // An earlier run for a replaced project may still be in flight; it must not write.
      current?.controller.abort();
      const run: Run = {
        controller: new AbortController(),
        projectId: project.id,
      };
      current = run;
      set({ arrangeActivity: { status: "running" }, draft: null });
      const result = await options.api.arrange(
        resolveGuideline(guideline, project),
        project.fixtures,
        collectionOf(project).id,
        run.controller.signal,
      );
      if (current !== run) {
        return;
      }
      current = null;
      const now = get().project;
      if (now.id !== run.projectId) {
        set({ arrangeActivity: IDLE });
        return;
      }
      if (!result.ok) {
        set({ arrangeActivity: failure(result) });
        return;
      }
      const next = applyProposal(now, result.value);
      // The answer is one step of the history, whatever it replaced.
      set((state) => ({
        project: next,
        step: cutStep(state.step, next),
        selection: null,
        notice: { kind: "arranged", count: occupied(next) },
        arrangeActivity: IDLE,
        history: record(state.history, arrangementOf(now), "edit"),
        arrangeLandings: state.arrangeLandings + 1,
      }));
    },

    cancelArrange: () => {
      if (current === null) {
        return;
      }
      current.controller.abort();
      current = null;
      set({ arrangeActivity: IDLE });
    },
  };
}
