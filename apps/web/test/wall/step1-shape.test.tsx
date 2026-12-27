import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Region } from "@vm-planner/wall";
import { App } from "../../src/wall/App.tsx";
import { SHAPE_HINT } from "../../src/wall/step1/frame-text.ts";
import {
  at,
  installBrowserStubs,
  overlay,
  photoAndFrame,
  photoImage,
  type Mounted,
} from "./step1-mount.tsx";
import { createWorld, persist, putGatedProject } from "./world.ts";

installBrowserStubs();
afterEach(cleanup);

// The frame of `photoAndFrame` is x .2, y .1, 0.5 wide, 0.6 high: (200, 50) to (700, 350) px
// of the 1000 x 500 box. The middle of its top edge is (450, 50).
const handle = (name: string, index: number): Element => {
  const found = document.querySelector(`[data-${name}="${String(index)}"]`);
  if (found === null) {
    throw new Error(`no ${name} handle ${String(index)}`);
  }
  return found;
};

const regionOf = (world: Mounted): Region => {
  const { region } = world.store.getState().project;
  if (region === null) {
    throw new Error("no frame");
  }
  return region;
};

/** Pulls a point out of the top edge up to (450, 10) px and lets go: five points. */
const pullTopEdge = async (world: Mounted): Promise<void> => {
  const box = overlay();
  fireEvent.pointerDown(handle("edge", 0), at(450, 50));
  fireEvent.pointerMove(box, at(450, 10));
  fireEvent.pointerUp(box, at(450, 10));
  await waitFor(() => {
    expect(regionOf(world).shape).toHaveLength(5);
  });
};

describe("step 1: the frame's shape", () => {
  it("shows a round handle in the middle of each side and a hint under the stage", async () => {
    await photoAndFrame();
    expect(document.querySelectorAll("[data-edge]")).toHaveLength(4);
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(4);
    expect(document.querySelectorAll("[data-point]")).toHaveLength(0);
    expect(screen.getByText(SHAPE_HINT)).toBeTruthy();
  });

  it("commits five points and a larger box when a middle handle is dragged out", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    const region = regionOf(world);
    expect(region.shape?.[1]?.[0]).toBeCloseTo(0.45);
    expect(region.shape?.[1]?.[1]).toBeCloseTo(0.02);
    expect(region.y).toBeCloseTo(0.02);
    expect(region.height).toBeCloseTo(0.68);
    expect(region.x).toBeCloseTo(0.2);
    expect(region.width).toBeCloseTo(0.5);
    // The shape is a frame change: the detection runs again, with the shape.
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    expect(world.api.detectCalls[1]?.region.shape).toHaveLength(5);
    // The frame is a shape now: every point and every edge has a handle, the corners are gone.
    expect(document.querySelectorAll("[data-point]")).toHaveLength(5);
    expect(document.querySelectorAll("[data-edge]")).toHaveLength(5);
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(0);
    expect(screen.getByTestId("frame-shape")).toBeTruthy();
  });

  it("moves a point of the shape", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    const box = overlay();
    fireEvent.pointerDown(handle("point", 1), at(450, 10));
    fireEvent.pointerMove(box, at(500, 100));
    fireEvent.pointerUp(box, at(500, 100));
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[0]).toBeCloseTo(0.5);
    });
    const region = regionOf(world);
    expect(region.shape?.[1]?.[1]).toBeCloseTo(0.2);
    expect(region.shape).toHaveLength(5);
    // The box follows the points: the top is the corners' again.
    expect(region.y).toBeCloseTo(0.1);
    expect(region.height).toBeCloseTo(0.6);
  });

  it("removes a point with a double-click and is a rectangle again at four corners", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    // The box holds the pointer, so a double-click is two releases on the point, a few px off-centre.
    for (let tap = 0; tap < 2; tap += 1) {
      fireEvent.pointerDown(handle("point", 1), at(455, 14));
      fireEvent.pointerUp(overlay(), at(455, 14));
    }
    await waitFor(() => {
      expect(regionOf(world).shape).toBeUndefined();
    });
    const region = regionOf(world);
    expect(region.y).toBeCloseTo(0.1);
    expect(region.height).toBeCloseTo(0.6);
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(4);
    expect(document.querySelectorAll("[data-point]")).toHaveLength(0);
  });

  it("commits nothing for one tap on a point, or two taps on different points", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    const before = world.store.getState().project;
    fireEvent.pointerDown(handle("point", 1), at(455, 14));
    fireEvent.pointerUp(overlay(), at(455, 14));
    fireEvent.pointerDown(handle("point", 2), at(703, 52));
    fireEvent.pointerUp(overlay(), at(703, 52));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(2);
    expect(document.querySelectorAll("[data-point]")).toHaveLength(5);
  });

  it("commits the last valid shape when a drag would cross another edge", async () => {
    const world = await photoAndFrame();
    const box = overlay();
    fireEvent.pointerDown(handle("edge", 0), at(450, 50));
    fireEvent.pointerMove(box, at(450, 10));
    // Below the bottom edge (y = 350): both edges of the new point would cross it.
    fireEvent.pointerMove(box, at(450, 450));
    fireEvent.pointerUp(box, at(450, 450));
    await waitFor(() => {
      expect(regionOf(world).shape).toHaveLength(5);
    });
    const point = regionOf(world).shape?.[1];
    expect(point?.[0]).toBeCloseTo(0.45);
    expect(point?.[1]).toBeCloseTo(0.02);
  });

  it("commits nothing when a middle handle is released where it was", async () => {
    const world = await photoAndFrame();
    const before = world.store.getState().project;
    fireEvent.pointerDown(handle("edge", 0), at(455, 58));
    fireEvent.pointerUp(overlay(), at(455, 58));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(1);
  });

  it("counts a tap with a pixel or two of drift as a tap: two of them remove the point", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    const box = overlay();
    fireEvent.pointerDown(handle("point", 1), at(450, 10));
    fireEvent.pointerUp(box, at(451, 11));
    // The first tap moved nothing: no commit, no new detection.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(regionOf(world).shape).toHaveLength(5);
    expect(world.api.detectCalls).toHaveLength(2);
    fireEvent.pointerDown(handle("point", 1), at(450, 10));
    fireEvent.pointerUp(box, at(448, 10));
    await waitFor(() => {
      expect(regionOf(world).shape).toBeUndefined();
    });
  });

  it("commits nothing for a click on a middle handle with a pixel or two of drift", async () => {
    const world = await photoAndFrame();
    const before = world.store.getState().project;
    const box = overlay();
    fireEvent.pointerDown(handle("edge", 0), at(450, 50));
    fireEvent.pointerMove(box, at(451, 51));
    // Within the slop no point is shown yet.
    expect(document.querySelectorAll("[data-point]")).toHaveLength(0);
    fireEvent.pointerUp(box, at(452, 51));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.store.getState().project).toBe(before);
    expect(world.api.detectCalls).toHaveLength(1);
    expect(document.querySelectorAll("[data-point]")).toHaveLength(0);
  });

  it("still moves a point and inserts one when the drag is beyond the slop", async () => {
    const world = await photoAndFrame();
    const box = overlay();
    fireEvent.pointerDown(handle("edge", 0), at(450, 50));
    fireEvent.pointerUp(box, at(450, 46));
    await waitFor(() => {
      expect(regionOf(world).shape).toHaveLength(5);
    });
    fireEvent.pointerDown(handle("point", 1), at(450, 46));
    fireEvent.pointerUp(box, at(450, 41));
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[1]).toBeCloseTo(41 / 500);
    });
  });

  it("ignores a second pointer while a point is being dragged", async () => {
    const world = await photoAndFrame();
    await pullTopEdge(world);
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    const box = overlay();
    const other = (x: number, y: number) => ({ ...at(x, y), pointerId: 2 });
    fireEvent.pointerDown(handle("point", 1), at(450, 10));
    fireEvent.pointerMove(box, at(500, 100));
    // A second finger goes down on the photo, moves and lifts: nothing changes.
    fireEvent.pointerDown(box, other(100, 400));
    fireEvent.pointerMove(box, other(300, 450));
    fireEvent.pointerUp(box, other(300, 450));
    expect(world.store.getState().project.region?.shape).toHaveLength(5);
    expect(world.api.detectCalls).toHaveLength(2);
    fireEvent.pointerUp(box, at(500, 100));
    await waitFor(() => {
      expect(regionOf(world).shape?.[1]?.[0]).toBeCloseTo(0.5);
    });
    expect(regionOf(world).shape).toHaveLength(5);
  });

  it("shows no handles and no hint on a locked frame", async () => {
    const world = createWorld();
    const project = await putGatedProject(world.images, {
      region: {
        x: 0.2,
        y: 0.1,
        width: 0.5,
        height: 0.6,
        shape: [
          [0.2, 0.1],
          [0.7, 0.1],
          [0.7, 0.7],
          [0.45, 0.4],
          [0.2, 0.7],
        ],
      },
    });
    persist(world, { step: 1, project });
    render(<App store={world.newStore()} images={world.images} />);
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    expect(screen.getByTestId("frame-shape")).toBeTruthy();
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(0);
    expect(document.querySelectorAll("[data-edge]")).toHaveLength(0);
    expect(document.querySelectorAll("[data-point]")).toHaveLength(0);
    expect(screen.queryByText(SHAPE_HINT)).toBeNull();
  });
});
