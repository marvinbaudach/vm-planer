import { aborted } from "./aborted.ts";
import { MAX_WAITING_STEPS, OUTLINE_BUDGET_MS } from "./config.ts";
import { decodeBox } from "./decode.ts";
import { embedFrame, type Embedding } from "./embed.ts";
import { createSerial } from "./serial.ts";
import { shapeRings } from "./simplify.ts";
import { loadSessions, modelFilesPresent, type Sessions } from "./session.ts";
import { traceHoles, traceParts } from "./trace.ts";
import type { BoxOutliner, Outline, OutlineBox, Outliner } from "./types.ts";

export type { BoxOutliner, Outline, OutlineBox, Outliner } from "./types.ts";

/** What `createOutliner` takes besides the directory. */
export type OutlinerOptions = {
  /**
   * Receives the cause when the sessions fail to load, once per attempt. The
   * next request tries again. Library code does not log; the caller decides.
   */
  readonly onError?: (error: unknown) => void;
  /** Replaces `loadSessions` (tests). */
  readonly load?: (dir: string) => Promise<Sessions>;
  /** Replaces `OUTLINE_BUDGET_MS` (tests). */
  readonly budgetMs?: number;
};

/** An embedding together with the sessions that made it, so the decode step needs no second load. */
type Embedded = { readonly embedding: Embedding; readonly sessions: Sessions };

/**
 * The outliner for the models in `dir`, or `undefined` when a model file is
 * missing. The sessions load on first use and stay loaded; a failed load is
 * reported to `options.onError` and not remembered. Every failure (a binary
 * that does not load, a decoder error, a full queue, the time budget) leaves
 * the affected boxes without an outline; nothing rejects. Of one request, only
 * the embedding step can be refused by a full queue: its decode step has been
 * paid for already and waits its turn.
 */
export function createOutliner(
  dir: string,
  options: OutlinerOptions = {},
): Outliner | undefined {
  if (!modelFilesPresent(dir)) return undefined;
  const load = options.load ?? loadSessions;
  const budgetMs = options.budgetMs ?? OUTLINE_BUDGET_MS;
  const serial = createSerial(MAX_WAITING_STEPS);
  let loading: Promise<Sessions> | undefined;
  const sessions = (): Promise<Sessions> =>
    (loading ??= load(dir).catch((error: unknown) => {
      loading = undefined;
      try {
        options.onError?.(error);
      } catch {
        // A reporter that throws must not turn a missing outline into a failure.
      }
      throw error;
    }));

  return (photo, region, requestSignal): BoxOutliner => {
    const embedded = serial.run(async (): Promise<Embedded> => {
      requestSignal?.throwIfAborted();
      const loaded = await sessions();
      return {
        sessions: loaded,
        embedding: await embedFrame(loaded, photo, region),
      };
    });
    // A vision failure may end the request before anyone awaits this.
    embedded.catch(() => undefined);

    return async (boxes) => {
      const none = boxes.map((): undefined => undefined);
      if (boxes.length === 0) return none;
      const budget = AbortSignal.any([
        AbortSignal.timeout(budgetMs),
        ...(requestSignal === undefined ? [] : [requestSignal]),
      ]);
      const work = (async (): Promise<(Outline | undefined)[]> => {
        const { embedding, sessions: loaded } = await embedded;
        return serial.run(
          async () => {
            const outlines: (Outline | undefined)[] = [];
            for (const box of boxes) {
              outlines.push(
                budget.aborted
                  ? undefined
                  : await outlineOf(loaded, embedding, box),
              );
            }
            return outlines;
          },
          { bypassCap: true },
        );
      })().catch(() => none);
      return Promise.race([work, aborted(budget).then(() => none)]);
    };
  };
}

/** The outline of one box, or `undefined` when the decoder fails or finds nothing. */
async function outlineOf(
  sessions: Sessions,
  embedding: Embedding,
  box: OutlineBox,
): Promise<Outline | undefined> {
  try {
    const mask = await decodeBox(sessions, embedding, box);
    const rings = shapeRings(
      traceParts(mask.data, mask.width, mask.height),
      mask.width,
      mask.height,
      traceHoles(mask.data, mask.width, mask.height),
    );
    return rings.length === 0 ? undefined : rings;
  } catch {
    return undefined;
  }
}
