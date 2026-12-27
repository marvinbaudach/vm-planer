/** What drei's `useProgress` reports; counts run on across batches and never reset. */
export type LoadingSnapshot = {
  active: boolean;
  loaded: number;
  total: number;
};

export const LOADING_LABEL = "Loading collection…";

/**
 * The line to show while anything is loading, or null when nothing is. The
 * counts are cumulative and not a meaningful progress (the HDRI is an item,
 * a model counts twice, the total grows per batch), so they only tell whether
 * an item is still outstanding. A failed load still ends its item; a batch
 * whose items have all ended is over even if `active` has not flipped yet.
 */
export function loadingLabel(snapshot: LoadingSnapshot): string | null {
  return snapshot.active && snapshot.loaded < snapshot.total
    ? LOADING_LABEL
    : null;
}
