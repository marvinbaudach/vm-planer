import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Region } from "@vm-planner/wall";
import { HANDLE_PX, edgeHandleFits } from "../../src/wall/step1/ShapeLayer.tsx";
import {
  BOX,
  at,
  installBrowserStubs,
  overlay,
  photoAndFrame,
} from "./step1-mount.tsx";

installBrowserStubs();
afterEach(cleanup);

const BOX_PX = { width: 1000, height: 500 };

// A rectangle from (0.1, 0.1), `width` of the box wide and 0.4 high.
const rectangle = (width: number): Region => ({
  x: 0.1,
  y: 0.1,
  width,
  height: 0.4,
});

describe("edgeHandleFits", () => {
  it("needs an edge of two handle sides: the middle handle then touches the points' squares at most", () => {
    const wide = (px: number): Region => rectangle(px / BOX_PX.width);
    expect(edgeHandleFits(wide(2 * HANDLE_PX), 0, BOX_PX)).toBe(true);
    expect(edgeHandleFits(wide(2 * HANDLE_PX - 1), 0, BOX_PX)).toBe(false);
    // The bottom edge (2) is as long as the top edge, the side edges (1, 3) are 200 px.
    expect(edgeHandleFits(wide(2 * HANDLE_PX - 1), 2, BOX_PX)).toBe(false);
    expect(edgeHandleFits(wide(2 * HANDLE_PX - 1), 1, BOX_PX)).toBe(true);
  });

  it("measures a slanted edge by its longer side on screen, as the handles are squares", () => {
    const slanted = (dx: number, dy: number): Region => ({
      x: 0.1,
      y: 0.1,
      width: dx / BOX_PX.width,
      height: dy / BOX_PX.height,
      shape: [
        [0.1, 0.1],
        [0.1 + dx / BOX_PX.width, 0.1 + dy / BOX_PX.height],
        [0.1, 0.1 + dy / BOX_PX.height],
      ],
    });
    // A diagonal of 40 x 40 px is 57 px long, but its halves are only 20 px away on each axis:
    // the squares overlap.
    expect(edgeHandleFits(slanted(40, 40), 0, BOX_PX)).toBe(false);
    expect(edgeHandleFits(slanted(48, 40), 0, BOX_PX)).toBe(true);
    expect(edgeHandleFits(slanted(40, 48), 0, BOX_PX)).toBe(true);
  });
});

describe("step 1: the middle handles on short edges", () => {
  it("leaves out the middle handle of an edge too short for it, and keeps the others", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () => ({
        ...BOX,
        right: BOX.width,
        bottom: BOX.height,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    );
    const world = await photoAndFrame();
    const box = overlay();
    const edge = (index: number): Element | null =>
      document.querySelector(`[data-edge="${String(index)}"]`);
    // The frame's sides are 500 and 300 px: all four middle handles are there.
    expect(document.querySelectorAll("[data-edge]")).toHaveLength(4);
    fireEvent.pointerDown(edge(0) as Element, at(450, 50));
    fireEvent.pointerMove(box, at(450, 10));
    fireEvent.pointerUp(box, at(450, 10));
    await waitFor(() => {
      expect(world.store.getState().project.region?.shape).toHaveLength(5);
    });
    expect(document.querySelectorAll("[data-edge]")).toHaveLength(5);
    // The new point moves next to the frame's corner at (200, 50): the edge between is 5 px.
    fireEvent.pointerDown(
      document.querySelector('[data-point="1"]') as Element,
      at(450, 10),
    );
    fireEvent.pointerMove(box, at(205, 50));
    fireEvent.pointerUp(box, at(205, 50));
    await waitFor(() => {
      expect(
        world.store.getState().project.region?.shape?.[1]?.[0],
      ).toBeCloseTo(0.205);
    });
    expect(edge(0)).toBeNull();
    expect(document.querySelectorAll("[data-edge]")).toHaveLength(4);
    expect(document.querySelectorAll("[data-point]")).toHaveLength(5);
  });
});
