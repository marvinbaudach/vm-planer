import { createWallApi } from "./api.ts";
import { createIndexedDbImageStore } from "./images/image-store.ts";
import { projectKeys } from "./images/project-keys.ts";
import { holdTabLock, otherTabsAlive } from "./images/tab-lock.ts";
import { cleanUpEarlierVisits } from "./startup.ts";
import { createPrepareRender, fetchImage } from "./step3/render-inputs.ts";
import { createBrandPicture } from "./step3/brand-picture.ts";
import { STORAGE_KEY, createWallStore } from "./store.ts";

/** The browser's image store, shared by the store and the components that show the photos. */
export const appImages = createIndexedDbImageStore();

/** Read before the store is built: building it writes its own entry. */
const startedFresh = ((): boolean => {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === null;
  } catch {
    return false;
  }
})();

/**
 * The app's store: kept in `sessionStorage`, so a reload keeps the project and a new tab or
 * visit starts empty. Photos are in IndexedDB; new projects get a random id.
 */
export const appStore = createWallStore({
  storage: () => sessionStorage,
  newId: () => crypto.randomUUID(),
  api: createWallApi({ fetch: (input, init) => fetch(input, init) }),
  images: appImages,
  prepareRender: createPrepareRender(fetchImage),
  brandPicture: createBrandPicture(fetchImage),
  detectDelayMs: 1200,
});

/** Called once by the page: marks this tab as open and, on a new visit, cleans up old leftovers. */
export function startApp(): Promise<void> {
  const tabId = crypto.randomUUID();
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  holdTabLock(locks, tabId);
  return cleanUpEarlierVisits({
    fresh: startedFresh,
    legacyStorage: localStorage,
    legacyKey: STORAGE_KEY,
    images: appImages,
    inUse: () => projectKeys(appStore.getState().project),
    otherTabsAlive: () => otherTabsAlive(locks, tabId),
  });
}
