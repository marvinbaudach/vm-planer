import type { ImageStore } from "../../src/wall/images/image-store.ts";

export type MemoryImages = ImageStore & {
  readonly blobs: Map<string, Blob>;
  /** The keys in the order they were handed out. */
  readonly keys: () => readonly string[];
  /**
   * Makes a `put` reject, as a full or blocked browser store would: the next one, or with
   * `after` the one that many puts later.
   */
  readonly failNextPut: (after?: number) => void;
};

/** An in-memory image store; two stores built on one instance share their blobs. */
export function createMemoryImages(): MemoryImages {
  const blobs = new Map<string, Blob>();
  let counter = 0;
  let failIn: number | null = null;
  return {
    blobs,
    keys: () => [...blobs.keys()],
    failNextPut: (after = 0) => {
      failIn = after;
    },
    put: (blob) => {
      if (failIn !== null) {
        if (failIn === 0) {
          failIn = null;
          return Promise.reject(new Error("quota"));
        }
        failIn -= 1;
      }
      counter += 1;
      const key = `idb:test-${String(counter)}`;
      blobs.set(key, blob);
      return Promise.resolve(key);
    },
    get: (key) => Promise.resolve(blobs.get(key)),
    remove: (key) => {
      blobs.delete(key);
      return Promise.resolve();
    },
    list: () => Promise.resolve([...blobs.keys()]),
  };
}
