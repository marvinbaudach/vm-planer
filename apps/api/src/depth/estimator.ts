import type { Depth, Region } from "@vm-planner/wall";
import { aborted } from "../segment/aborted.ts";
import { MAX_WAITING_STEPS } from "../segment/config.ts";
import { createSerial } from "../segment/serial.ts";
import type { OutlineBox } from "../segment/types.ts";
import { DEPTH_BUDGET_MS } from "./config.ts";
import { depthMap } from "./map.ts";
import { measureDepth, type NearnessMap, type WallCache } from "./measure.ts";
import {
  depthFilePresent,
  loadDepthSession,
  type DepthSession,
} from "./session.ts";

/** One depth per box, in order; `undefined` where it could not be measured. Never rejects. */
export type BoxDepths = (
  boxes: readonly OutlineBox[],
) => Promise<(Depth | undefined)[]>;

/**
 * Starts the depth map of `photo` at once and returns the function that
 * measures boxes once they are known, so the model runs while the vision model
 * is still answering.
 */
export type DepthEstimator = (
  photo: Uint8Array,
  region: Region,
  signal?: AbortSignal,
) => BoxDepths;

/** What `createDepthEstimator` takes besides the directory. */
export type DepthEstimatorOptions = {
  /**
   * Receives the cause when the session fails to load, once per attempt. The
   * next request tries again. Library code does not log; the caller decides.
   */
  readonly onError?: (error: unknown) => void;
  /** Replaces `loadDepthSession` (tests). */
  readonly load?: (dir: string) => Promise<DepthSession>;
  /** Replaces `DEPTH_BUDGET_MS` (tests). */
  readonly budgetMs?: number;
};

/**
 * The depth estimator for the model in `dir`, or `undefined` when the model
 * file is missing. The session loads on first use and stays loaded; a failed
 * load is reported to `options.onError` and not remembered. Every failure (a
 * binary that does not load, an inference error, a full queue, the time
 * budget, an aborted request) leaves the boxes without a depth; nothing
 * rejects. Its queue is its own: one depth run at a time.
 */
export function createDepthEstimator(
  dir: string,
  options: DepthEstimatorOptions = {},
): DepthEstimator | undefined {
  if (!depthFilePresent(dir)) return undefined;
  const load = options.load ?? loadDepthSession;
  const budgetMs = options.budgetMs ?? DEPTH_BUDGET_MS;
  const serial = createSerial(MAX_WAITING_STEPS);
  let loading: Promise<DepthSession> | undefined;
  const session = (): Promise<DepthSession> =>
    (loading ??= load(dir).catch((error: unknown) => {
      loading = undefined;
      try {
        options.onError?.(error);
      } catch {
        // A reporter that throws must not turn a missing depth into a failure.
      }
      throw error;
    }));

  return (photo, region, requestSignal): BoxDepths => {
    // `run` rejects at once when the queue is full; `.catch` below is attached in the same turn.
    const map = serial.run(async (): Promise<NearnessMap> => {
      requestSignal?.throwIfAborted();
      return depthMap(await session(), photo);
    });
    // A vision failure may end the request before anyone awaits this.
    map.catch(() => undefined);

    return async (boxes) => {
      const none = boxes.map((): undefined => undefined);
      if (boxes.length === 0) return none;
      const budget = AbortSignal.any([
        AbortSignal.timeout(budgetMs),
        ...(requestSignal === undefined ? [] : [requestSignal]),
      ]);
      const work = map
        .then((nearness) => {
          const wallCache: WallCache = new Map();
          return boxes.map((box) =>
            measureDepth(nearness, region, box, wallCache),
          );
        })
        .catch(() => none);
      return Promise.race([work, aborted(budget).then(() => none)]);
    };
  };
}
