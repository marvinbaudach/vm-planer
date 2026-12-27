import {
  createFixture,
  createProject,
  placeProduct,
  type Arrangement,
  type Fixture,
  type Project,
  type Region,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { createWallStore, type WallState } from "../../src/wall/store.ts";
import {
  createFakeApi,
  type FakeApi,
  type FakeApiHandlers,
} from "./fake-api.ts";
import { createFakeBrand, type FakeBrand } from "./fake-brand.ts";
import { createFakePrepare, type FakePrepare } from "./fake-prepare.ts";
import { createMemoryImages, type MemoryImages } from "./memory-images.ts";
import { createMemoryStorage, type MemoryStorage } from "./memory-storage.ts";
import { TEST_COLLECTION_ID } from "./test-collection.ts";

export const REGION: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };

export type World = {
  readonly storage: MemoryStorage;
  readonly images: MemoryImages;
  readonly api: FakeApi;
  readonly prepare: FakePrepare;
  readonly brand: FakeBrand;
  /** A store on the shared storage and image store; ids count up per store. */
  readonly newStore: (
    prefix?: string,
    detectDelayMs?: number,
  ) => StoreApi<WallState>;
};

/** Storage, image store and fake api that several stores (a "reload") can share. */
export function createWorld(
  handlers: FakeApiHandlers = {},
  arrangement: Arrangement = [],
): World {
  const storage = createMemoryStorage();
  const images = createMemoryImages();
  const api = createFakeApi(handlers);
  const prepare = createFakePrepare([], arrangement);
  const brand = createFakeBrand();
  return {
    storage,
    images,
    api,
    prepare,
    brand,
    newStore: (prefix = "id", detectDelayMs = 0) => {
      let counter = 0;
      return createWallStore({
        storage: () => storage,
        newId: () => {
          counter += 1;
          return `${prefix}-${String(counter)}`;
        },
        api,
        images,
        prepareRender: prepare.prepare,
        brandPicture: brand.brandPicture,
        detectDelayMs,
      });
    },
  };
}

/** An added rail with the coat on its first slot: the one placement that opens step 3. */
export function placedRail(): Fixture {
  return placeProduct(
    createFixture({
      id: "placed-rail",
      type: "rail",
      origin: "added",
      x: 0.1,
      width: 0.28,
    }),
    0,
    "boss-suede-jacket",
  );
}

/** A project that passes the gate: photo, frame and cleared photo, their blobs in the store. */
export async function putGatedProject(
  images: MemoryImages,
  overrides: Partial<Project> = {},
): Promise<Project> {
  const photoUrl = await images.put(new Blob(["photo"], { type: "image/png" }));
  const clearedPhotoUrl = await images.put(
    new Blob(["cleared"], { type: "image/png" }),
  );
  return {
    ...createProject("gated"),
    photoUrl,
    region: REGION,
    clearedPhotoUrl,
    collectionId: TEST_COLLECTION_ID,
    ...overrides,
  };
}

/** Stores a project and step in the world's storage, as an earlier session left them. */
export function persist(
  world: World,
  state: { readonly step: number; readonly project: Project },
): void {
  world.storage.setItem(
    "wall-configurator",
    JSON.stringify({ state, version: 1 }),
  );
}
