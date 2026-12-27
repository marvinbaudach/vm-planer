import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixture, type Project } from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { App } from "../../src/wall/App.tsx";
import type { WallState } from "../../src/wall/store.ts";
import { exampleOverrides } from "./step2-mount.tsx";
import {
  REGION,
  createWorld,
  persist,
  placedRail,
  putGatedProject,
  type World,
} from "./world.ts";

const DELAY_MS = 1200;
const MOVED = { ...REGION, x: REGION.x + 0.05 };

beforeEach(() => {
  URL.createObjectURL = () => "blob:step1-notice-frame";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

/** The example's detected rail and shelf with their pieces, back in step 1 after a reset. */
async function mountReset(
  overrides: Partial<Project> = exampleOverrides(),
  mounted = false,
): Promise<{ world: World; store: StoreApi<WallState> }> {
  const world = createWorld();
  const project = await putGatedProject(world.images, {
    ...overrides,
    clearedPhotoUrl: null,
  });
  persist(world, { step: 1, project });
  const store = world.newStore("id", DELAY_MS);
  if (mounted) {
    render(<App store={store} images={world.images} />);
  }
  return { world, store };
}

const statusLines = (): string[] =>
  screen.getAllByRole("status").map(({ textContent }) => textContent);

const DETECTED_PIECES = [
  "boss-suede-jacket",
  "boss-suit-jacket",
  "boss-suit-trousers",
  "boss-knit-polo",
  "boss-shirt",
];
const DETECTED_LINE =
  "Veloursjacke Malbano, Anzugsakko Huge, Anzughose Huge, Polo-Pullover Lancione und Hemd Hank wurden entfernt, weil";

describe("step 1: a new frame drops the detected fixtures with their pieces", () => {
  it("names the pieces and the reason, and keeps the line through the detection", async () => {
    vi.useFakeTimers();
    try {
      const { store } = await mountReset(exampleOverrides(), true);
      // The rail and the shelf are detected; the mannequin is added and stays.
      const before = DETECTED_PIECES;
      const change = store.getState().commitRegion(MOVED);
      await vi.advanceTimersByTimeAsync(0);
      expect(store.getState().notice).toEqual({
        kind: "fixtureGone",
        productIds: before,
        cause: "frame",
      });
      expect(statusLines().join("\n")).toContain(
        `${DETECTED_LINE} der Rahmen geändert wurde.`,
      );
      // The detection is delayed; its result must not wipe the line, nor say it twice.
      await vi.advanceTimersByTimeAsync(DELAY_MS);
      await change;
      expect(store.getState().detectionActivity.status).toBe("done");
      expect(store.getState().notice?.kind).toBe("fixtureGone");
      expect(
        statusLines().filter((line) => line.includes("wurden entfernt")),
      ).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("survives a further frame change before the detection", async () => {
    vi.useFakeTimers();
    try {
      const { store } = await mountReset();
      const first = store.getState().commitRegion(MOVED);
      await vi.advanceTimersByTimeAsync(600);
      const second = store
        .getState()
        .commitRegion({ ...MOVED, x: MOVED.x + 0.01 });
      await vi.advanceTimersByTimeAsync(DELAY_MS);
      await Promise.all([first, second]);
      expect(store.getState().notice).toMatchObject({
        kind: "fixtureGone",
        cause: "frame",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes with the next change of the user", async () => {
    vi.useFakeTimers();
    try {
      const { store } = await mountReset();
      const change = store.getState().commitRegion(MOVED);
      await vi.advanceTimersByTimeAsync(DELAY_MS);
      await change;
      const [entry] = store.getState().project.detected;
      store.getState().toggleKeep(entry?.id ?? "", false);
      expect(store.getState().notice).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says nothing for detected fixtures without pieces or for added ones", async () => {
    vi.useFakeTimers();
    try {
      const { store } = await mountReset({
        ...exampleOverrides(),
        fixtures: [
          createFixture({
            id: "det-rail",
            type: "rail",
            origin: "detected",
            x: 0.2,
            width: 0.3,
          }),
          placedRail(),
        ],
      });
      const change = store.getState().commitRegion(MOVED);
      await vi.advanceTimersByTimeAsync(DELAY_MS);
      await change;
      expect(store.getState().notice).toBeNull();
      expect(store.getState().project.fixtures.map(({ id }) => id)).toContain(
        "placed-rail",
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("step 1: a new detection drops the detected fixtures with their pieces", () => {
  it("names the pieces and the reason", async () => {
    const { store } = await mountReset(exampleOverrides(), true);
    await store.getState().runDetection();
    const notice = store.getState().notice;
    expect(notice).toMatchObject({ kind: "fixtureGone", cause: "redetected" });
    expect(notice?.kind === "fixtureGone" ? notice.productIds : []).toEqual(
      DETECTED_PIECES,
    );
    expect(statusLines().join("\n")).toContain(
      `${DETECTED_LINE} die Möbel neu erkannt wurden.`,
    );
  });

  it("says nothing when the fixtures carried no pieces", async () => {
    const { store } = await mountReset({
      ...exampleOverrides(),
      fixtures: [
        createFixture({
          id: "det-rail",
          type: "rail",
          origin: "detected",
          x: 0.2,
          width: 0.3,
        }),
      ],
    });
    await store.getState().runDetection();
    expect(store.getState().detectionActivity.status).toBe("done");
    expect(store.getState().notice).toBeNull();
  });
});
