/**
 * Where the browser keeps the photos. A project holds only the key, never the bytes: the keys
 * of `photoUrl` and `clearedPhotoUrl` are the ones `put` handed out.
 */
export type ImageStore = {
  /** Stores the blob and returns its key. Rejects when the browser cannot store it. */
  readonly put: (blob: Blob) => Promise<string>;
  /** The blob under that key, or `undefined` when it is gone. */
  readonly get: (key: string) => Promise<Blob | undefined>;
  /** Removes the blob. An unknown key is not an error. */
  readonly remove: (key: string) => Promise<void>;
  /** Every key the store holds, whoever put it there. */
  readonly list: () => Promise<readonly string[]>;
};

export const DATABASE_NAME = "wall-configurator";
export const OBJECT_STORE_NAME = "images";
export const KEY_PREFIX = "idb:";
const DATABASE_VERSION = 1;

const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("IndexedDB request failed"));
    };
  });

const finish = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
    };
  });

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(OBJECT_STORE_NAME);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("IndexedDB cannot be opened"));
    };
  });
}

/** The image store on IndexedDB: database `wall-configurator`, object store `images`. */
export function createIndexedDbImageStore(): ImageStore {
  let opened: Promise<IDBDatabase> | null = null;
  const database = (): Promise<IDBDatabase> => {
    opened ??= openDatabase().catch((error: unknown) => {
      opened = null;
      throw error;
    });
    return opened;
  };

  return {
    put: async (blob) => {
      const db = await database();
      const key = `${KEY_PREFIX}${crypto.randomUUID()}`;
      const transaction = db.transaction(OBJECT_STORE_NAME, "readwrite");
      transaction.objectStore(OBJECT_STORE_NAME).put(blob, key);
      await finish(transaction);
      return key;
    },
    get: async (key) => {
      const db = await database();
      const transaction = db.transaction(OBJECT_STORE_NAME, "readonly");
      const found = await settle<unknown>(
        transaction.objectStore(OBJECT_STORE_NAME).get(key),
      );
      return found instanceof Blob ? found : undefined;
    },
    remove: async (key) => {
      const db = await database();
      const transaction = db.transaction(OBJECT_STORE_NAME, "readwrite");
      transaction.objectStore(OBJECT_STORE_NAME).delete(key);
      await finish(transaction);
    },
    list: async () => {
      const db = await database();
      const transaction = db.transaction(OBJECT_STORE_NAME, "readonly");
      const keys = await settle(
        transaction.objectStore(OBJECT_STORE_NAME).getAllKeys(),
      );
      return keys.filter((key) => typeof key === "string");
    },
  };
}
