import { describe, expect, it, vi } from "vitest";
import { cleanUpEarlierVisits } from "../../src/wall/startup.ts";
import { createProject } from "@vm-planner/wall";
import { projectKeys } from "../../src/wall/images/project-keys.ts";
import { holdTabLock, otherTabsAlive } from "../../src/wall/images/tab-lock.ts";
import { STORAGE_KEY } from "../../src/wall/store.ts";
import { createMemoryImages } from "./memory-images.ts";
import { createMemoryStorage } from "./memory-storage.ts";

const blob = (): Blob => new Blob(["x"], { type: "image/png" });

async function leftovers() {
  const legacy = createMemoryStorage();
  legacy.setItem(STORAGE_KEY, "{}");
  legacy.setItem("other", "kept");
  const images = createMemoryImages();
  const old = await images.put(blob());
  const mine = await images.put(blob());
  return { legacy, images, old, mine };
}

describe("cleanUpEarlierVisits", () => {
  it("removes the old local key and the photos nobody uses on a fresh start", async () => {
    const { legacy, images, old, mine } = await leftovers();
    await cleanUpEarlierVisits({
      fresh: true,
      legacyStorage: legacy,
      legacyKey: STORAGE_KEY,
      images,
      inUse: () => [mine, null],
      otherTabsAlive: () => Promise.resolve(false),
    });
    expect(legacy.data.has(STORAGE_KEY)).toBe(false);
    expect(legacy.data.get("other")).toBe("kept");
    expect(images.keys()).toEqual([mine]);
    expect(images.blobs.has(old)).toBe(false);
  });

  it("keeps the photos but still drops the old key while another tab is open", async () => {
    const { legacy, images } = await leftovers();
    await cleanUpEarlierVisits({
      fresh: true,
      legacyStorage: legacy,
      legacyKey: STORAGE_KEY,
      images,
      inUse: () => [],
      otherTabsAlive: () => Promise.resolve(true),
    });
    expect(legacy.data.has(STORAGE_KEY)).toBe(false);
    expect(images.blobs.size).toBe(2);
  });

  it("touches nothing on a reload", async () => {
    const { legacy, images } = await leftovers();
    await cleanUpEarlierVisits({
      fresh: false,
      legacyStorage: legacy,
      legacyKey: STORAGE_KEY,
      images,
      inUse: () => [],
      otherTabsAlive: () => Promise.resolve(false),
    });
    expect(legacy.data.has(STORAGE_KEY)).toBe(true);
    expect(images.blobs.size).toBe(2);
  });

  it("does not throw when the image store cannot be read", async () => {
    const { legacy, images } = await leftovers();
    await expect(
      cleanUpEarlierVisits({
        fresh: true,
        legacyStorage: legacy,
        legacyKey: STORAGE_KEY,
        images: { ...images, list: () => Promise.reject(new Error("x")) },
        inUse: () => [],
        otherTabsAlive: () => Promise.resolve(false),
      }),
    ).resolves.toBeUndefined();
  });
});

type FakeLocks = LockManager & { readonly names: string[] };

function fakeLocks(held: readonly string[]): FakeLocks {
  const names = [...held];
  return {
    names,
    request: vi.fn((name: string) => {
      names.push(name);
      return new Promise<never>(() => undefined);
    }),
    query: () => Promise.resolve({ held: names.map((name) => ({ name })) }),
  };
}

describe("tab lock", () => {
  it("sees another wall tab but not itself or foreign locks", async () => {
    expect(await otherTabsAlive(fakeLocks([]), "me")).toBe(false);
    expect(await otherTabsAlive(fakeLocks(["wall-tab-me"]), "me")).toBe(false);
    expect(await otherTabsAlive(fakeLocks(["something-else"]), "me")).toBe(
      false,
    );
    expect(await otherTabsAlive(fakeLocks(["wall-tab-you"]), "me")).toBe(true);
  });

  it("assumes another tab when the API is missing or fails", async () => {
    expect(await otherTabsAlive(undefined, "me")).toBe(true);
    const failing = {
      query: () => Promise.reject(new Error("x")),
    } as unknown as LockManager;
    expect(await otherTabsAlive(failing, "me")).toBe(true);
  });

  it("holds a lock named after the tab", () => {
    const locks = fakeLocks([]);
    holdTabLock(locks, "me");
    expect(locks.names).toEqual(["wall-tab-me"]);
    expect(() => {
      holdTabLock(undefined, "me");
    }).not.toThrow();
  });
});

describe("the page's store", () => {
  it("persists in sessionStorage, not localStorage, and a new visit drops the old key", async () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(STORAGE_KEY, '{"state":{},"version":1}');
    vi.resetModules();
    const app = await import("../../src/wall/app-store.ts");
    app.appStore.setState({ step: 1 });
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{"state":{},"version":1}');
    await app.startApp();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it("keeps the old local key untouched on a reload (project in sessionStorage)", async () => {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem(STORAGE_KEY, "{}");
    localStorage.setItem(STORAGE_KEY, "old");
    vi.resetModules();
    const app = await import("../../src/wall/app-store.ts");
    await app.startApp();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("old");
  });
});

describe("projectKeys", () => {
  const version = (id: string, videoUrl?: string) => ({
    id,
    createdAt: "2026-11-25T10:00:00.000Z",
    imageUrl: `idb:${id}`,
    ...(videoUrl === undefined ? {} : { videoUrl }),
    snapshot: { fixtures: [], light: { kelvin: 3500, intensity: 80 } },
  });

  it("lists the photos and every version's image and clip, without the empty ones", () => {
    const project = {
      ...createProject("p"),
      photoUrl: "idb:photo",
      clearedPhotoUrl: null,
      versions: [version("a", "idb:clip-a"), version("b")],
    };
    expect(projectKeys(project)).toEqual([
      "idb:photo",
      "idb:a",
      "idb:clip-a",
      "idb:b",
    ]);
  });

  it("keeps a clip out of the startup sweep", async () => {
    const images = createMemoryImages();
    const image = await images.put(blob());
    const clip = await images.put(blob());
    const orphan = await images.put(blob());
    const project = {
      ...createProject("p"),
      versions: [{ ...version("a", clip), imageUrl: image }],
    };
    await cleanUpEarlierVisits({
      fresh: true,
      legacyStorage: createMemoryStorage(),
      legacyKey: STORAGE_KEY,
      images,
      inUse: () => projectKeys(project),
      otherTabsAlive: () => Promise.resolve(false),
    });
    expect(images.keys()).toEqual([image, clip]);
    expect(images.blobs.has(orphan)).toBe(false);
  });
});
