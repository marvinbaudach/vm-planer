import type { StateStorage } from "zustand/middleware";

export type MemoryStorage = StateStorage & {
  readonly data: Map<string, string>;
};

/** An in-memory stand-in for `sessionStorage`; two stores on one instance share their data. */
export function createMemoryStorage(): MemoryStorage {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (name) => data.get(name) ?? null,
    setItem: (name, value) => {
      data.set(name, value);
    },
    removeItem: (name) => {
      data.delete(name);
    },
  };
}
