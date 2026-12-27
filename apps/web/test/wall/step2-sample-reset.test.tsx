import { render, screen, waitFor } from "@testing-library/react";
import { createFixture } from "@vm-planner/wall";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { StoreApi } from "zustand";
import { App } from "../../src/wall/App.tsx";
import {
  arrangementOf,
  sameArrangement,
  startingArrangement,
} from "../../src/wall/history.ts";
import type { Sample } from "../../src/wall/sample.ts";
import { createWallStore, type WallState } from "../../src/wall/store.ts";
import { pngBlob } from "./fake-api.ts";
import { installBrowserStubs } from "./step1-mount.tsx";
import { inSidebar } from "./step2-mount.tsx";
import { createWorld, persist, putGatedProject, type World } from "./world.ts";

installBrowserStubs();

const RESET = "Aufbau zurücksetzen";

const sample = (): Promise<Sample> =>
  Promise.resolve({
    photo: pngBlob("sample-photo"),
    region: { x: 0.07, y: 0.2206, width: 0.804, height: 0.625 },
    detected: [
      {
        id: "sample-rail",
        type: "rail",
        x: 0.18,
        width: 0.21,
        y: 0.26,
        height: 0.49,
        keep: true,
        empty: true,
      },
      {
        id: "sample-table",
        type: "table",
        x: 0.3,
        width: 0.53,
        y: 0.61,
        height: 0.38,
        depth: "front",
        keep: true,
        empty: true,
      },
    ],
    added: [
      { type: "mannequin", x: 0.07 },
      { type: "mannequin", x: 0.93 },
    ],
  });

/** A store on the world's storage that can load the sample; ids count up per store. */
function sampleStore(world: World, prefix = "id"): StoreApi<WallState> {
  let counter = 0;
  return createWallStore({
    storage: () => world.storage,
    newId: () => {
      counter += 1;
      return `${prefix}-${String(counter)}`;
    },
    api: world.api,
    images: world.images,
    prepareRender: world.prepare.prepare,
    brandPicture: ({ picture }) => Promise.resolve(picture),
    loadSample: sample,
  });
}

const loaded = async (world = createWorld()): Promise<StoreApi<WallState>> => {
  const store = sampleStore(world);
  await store.getState().loadSample();
  return store;
};

const mannequins = (store: StoreApi<WallState>) =>
  store.getState().project.fixtures.filter(({ type }) => type === "mannequin");

const isStart = (store: StoreApi<WallState>): boolean => {
  const { project } = store.getState();
  return sameArrangement(arrangementOf(project), startingArrangement(project));
};

describe("Aufbau zurücksetzen on the sample", () => {
  it("is not a change on a freshly loaded sample", async () => {
    const store = await loaded();
    expect(mannequins(store)).toHaveLength(2);
    expect(isStart(store)).toBe(true);
    const before = store.getState();
    store.getState().resetArrangement();
    expect(store.getState()).toBe(before);
  });

  it("brings both empty mannequins back after one was stocked and the other removed", async () => {
    const store = await loaded();
    const [left, right] = mannequins(store);
    if (left === undefined || right === undefined) {
      throw new Error("The sample has no two mannequins");
    }
    store.getState().placeProduct(left.id, 0, "boss-suede-jacket");
    store.getState().removeFixture(right.id);
    expect(mannequins(store)).toHaveLength(1);
    expect(isStart(store)).toBe(false);
    store.getState().resetArrangement();
    const { project } = store.getState();
    expect(project.fixtures.map(({ type }) => type)).toEqual([
      "rail",
      "table",
      "mannequin",
      "mannequin",
    ]);
    expect(mannequins(store).map(({ id, slots }) => ({ id, slots }))).toEqual(
      [left, right].map(({ id }) => ({ id, slots: [null, null, null] })),
    );
    expect(isStart(store)).toBe(true);
  });

  it("brings both mannequins back after both were removed", async () => {
    const store = await loaded();
    for (const { id } of mannequins(store)) {
      store.getState().removeFixture(id);
    }
    expect(mannequins(store)).toHaveLength(0);
    store.getState().resetArrangement();
    expect(store.getState().project.fixtures).toHaveLength(4);
    expect(mannequins(store)).toHaveLength(2);
  });

  it("keeps working after a reload", async () => {
    const world = createWorld();
    const first = await loaded(world);
    const [left] = mannequins(first);
    if (left === undefined) {
      throw new Error("The sample has no mannequin");
    }
    first.getState().removeFixture(left.id);
    const again = sampleStore(world, "again");
    expect(again.getState().project.sampleAdded).toHaveLength(2);
    again.getState().resetArrangement();
    expect(mannequins(again)).toHaveLength(2);
    expect(isStart(again)).toBe(true);
  });

  it("leaves a stored project without a sample as it was: reset still drops what was added", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, {
      detected: [
        { id: "det-rail", type: "rail", x: 0.1, width: 0.3, keep: true },
      ],
      fixtures: [
        createFixture({
          id: "added-table",
          type: "table",
          origin: "added",
          x: 0.5,
          width: 0.3,
        }),
      ],
    });
    persist(world, { step: 2, project });
    const store = world.newStore();
    expect(store.getState().project).toEqual(project);
    expect(store.getState().project.sampleAdded).toBeUndefined();
    store.getState().resetArrangement();
    expect(store.getState().project.fixtures.map(({ id }) => id)).toEqual([
      "det-rail",
    ]);
  });

  it("disables the button on a fresh sample and enables it after a change", async () => {
    const world = createWorld();
    const store = sampleStore(world);
    render(<App store={store} images={world.images} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Beispiel laden" }));
    await waitFor(() => {
      expect(store.getState().step).toBe(2);
    });
    const reset = (): HTMLButtonElement =>
      inSidebar().getByRole<HTMLButtonElement>("button", { name: RESET });
    expect(reset().disabled).toBe(true);
    const [left] = mannequins(store);
    if (left === undefined) {
      throw new Error("The sample has no mannequin");
    }
    store.getState().removeFixture(left.id);
    await waitFor(() => {
      expect(reset().disabled).toBe(false);
    });
    await user.click(reset());
    await waitFor(() => {
      expect(reset().disabled).toBe(true);
    });
    expect(mannequins(store)).toHaveLength(2);
  });
});
