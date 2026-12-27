import type { HiggsfieldClient } from "../higgsfield/types.ts";

export const EXIT_INTERRUPTED = 130;

export type Log = (message: string) => void;

const MAY_STILL_RUN =
  "the job may still be running and billed, check the Higgsfield dashboard.";

/**
 * Cancels every id in `openRequests` and empties the set (Ctrl-C and the final
 * cleanup both call this, so the ids are taken first). `cancelling` holds the
 * ids whose cancel has not answered yet, so a quit in the meantime can still
 * name them. A cancel that fails is logged with its id: the job may still be
 * running, and billed.
 */
export async function cancelOpenRequests(
  client: Pick<HiggsfieldClient, "cancel">,
  openRequests: Set<string>,
  log: Log,
  cancelling: Set<string>,
): Promise<void> {
  const ids = [...openRequests];
  openRequests.clear();
  ids.forEach((id) => cancelling.add(id));
  const results = await Promise.allSettled(
    ids.map((id) =>
      client.cancel(id).finally(() => {
        cancelling.delete(id);
      }),
    ),
  );
  results.forEach((result, index) => {
    const id = ids[index] ?? "(unknown)";
    if (result.status === "fulfilled") {
      log(`  cancel ${id}: ${result.value}`);
      return;
    }
    const why =
      result.reason instanceof Error
        ? result.reason.message
        : String(result.reason);
    log(`  cancel ${id} FAILED (${why}): ${MAY_STILL_RUN}`);
  });
}

export type InterruptDeps = {
  readonly controller: AbortController;
  readonly cancelOpen: () => Promise<void>;
  /** Ids whose cancel is still in flight; read when the second Ctrl-C quits. */
  readonly cancelling: ReadonlySet<string>;
  readonly log: Log;
  readonly exit: (code: number) => void;
};

/**
 * The SIGINT behaviour: the first Ctrl-C aborts the run and cancels what is
 * open, the second quits at once, naming the cancels that had not answered.
 */
export function createInterruptHandler(deps: InterruptDeps): {
  readonly onSigint: () => void;
  readonly wasInterrupted: () => boolean;
} {
  let interrupted = false;
  return {
    onSigint: () => {
      if (interrupted) {
        deps.cancelling.forEach((id) => {
          deps.log(`  cancel ${id} not answered yet: ${MAY_STILL_RUN}`);
        });
        deps.exit(EXIT_INTERRUPTED);
        return;
      }
      interrupted = true;
      deps.log(
        "\nInterrupted: cancelling open requests (press Ctrl-C again to quit at once).",
      );
      deps.controller.abort();
      void deps.cancelOpen();
    },
    wasInterrupted: () => interrupted,
  };
}
