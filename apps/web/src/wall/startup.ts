import type { ImageStore } from "./images/image-store.ts";

export type StartupOptions = {
  /** No project was found in this tab's session storage: a new visit, not a reload. */
  readonly fresh: boolean;
  /** Where earlier versions kept the project; only its one key is removed. */
  readonly legacyStorage: Pick<Storage, "removeItem">;
  readonly legacyKey: string;
  readonly images: ImageStore;
  /** The photo keys the current project holds; they are never removed. */
  readonly inUse: () => readonly (string | null)[];
  /** Whether another tab may still use stored photos. */
  readonly otherTabsAlive: () => Promise<boolean>;
};

/**
 * On a new visit, removes what earlier visits left behind: the old `localStorage` project and
 * the photos nobody references. The photos stay when another tab is open, because that tab may
 * still show them; they go with the next visit that finds no other tab. Never throws.
 */
export async function cleanUpEarlierVisits(
  options: StartupOptions,
): Promise<void> {
  if (!options.fresh) {
    return;
  }
  try {
    options.legacyStorage.removeItem(options.legacyKey);
  } catch {
    // Storage that cannot be written has nothing to clean up.
  }
  try {
    if (await options.otherTabsAlive()) {
      return;
    }
    const keep = new Set(options.inUse());
    const orphans = (await options.images.list()).filter(
      (key) => !keep.has(key),
    );
    await Promise.allSettled(orphans.map((key) => options.images.remove(key)));
  } catch {
    // A store that cannot be read keeps its photos; the next visit tries again.
  }
}
