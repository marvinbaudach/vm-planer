import { FORMATS } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { frameBars } from "../../src/scene/room/frames.ts";
import {
  FRAME_MULLION_M,
  mullionOffsets,
  paneCount,
} from "../../src/scene/window-panes.ts";
import { openingPlacements } from "../../src/scene/wall-geometry.ts";

const EPSILON = 1e-9;

describe("frameBars", () => {
  it("stays inside the opening", () => {
    for (const kind of ["window", "door"] as const) {
      for (const bar of frameBars(kind, 4.2, 3)) {
        expect(bar.center[0] - bar.size[0] / 2).toBeGreaterThanOrEqual(
          -2.1 - EPSILON,
        );
        expect(bar.center[0] + bar.size[0] / 2).toBeLessThanOrEqual(
          2.1 + EPSILON,
        );
        expect(bar.center[1] - bar.size[1] / 2).toBeGreaterThanOrEqual(
          -EPSILON,
        );
        expect(bar.center[1] + bar.size[1] / 2).toBeLessThanOrEqual(
          3 + EPSILON,
        );
      }
    }
  });

  it("gives a door two posts and a head, and a wide window mullions", () => {
    expect(frameBars("door", 2, 2.7)).toHaveLength(3);
    const window = frameBars("window", 4.2, 3);
    // Two posts, a head, a transom and one mullion fewer than panes.
    expect(window).toHaveLength(2 + 1 + 1 + (paneCount(4.2) - 1));
  });

  it("puts the mullions where the pane rule says, evenly between the posts", () => {
    const offsets = mullionOffsets(4.2);
    expect(offsets).toHaveLength(paneCount(4.2) - 1);
    const built = frameBars("window", 4.2, 3)
      .filter((bar) => bar.size[0] === FRAME_MULLION_M && bar.size[1] > 1)
      .map((bar) => bar.center[0]);
    expect(built).toEqual(offsets);
    // Symmetric about the window's middle, so mirroring the frame changes nothing.
    expect(offsets[0]).toBeCloseTo(-(offsets[1] ?? 0));
    expect(mullionOffsets(1.4)).toEqual([]);
  });

  it("gives a low window no transom", () => {
    expect(frameBars("window", 1.2, 2.5)).toHaveLength(3);
  });

  it("never splits a window into panes wider than the limit", () => {
    expect(paneCount(1.4)).toBe(1);
    expect(paneCount(4.2)).toBe(3);
    expect(paneCount(3.8)).toBe(3);
  });
});

describe("openingPlacements", () => {
  it("places every opening of a built wall, none of an open wall", () => {
    expect(openingPlacements(FORMATS.flagship)).toHaveLength(3);
    expect(openingPlacements(FORMATS.store)).toHaveLength(2);
    expect(openingPlacements(FORMATS["shop-in-shop"])).toHaveLength(0);
  });

  it("puts the front wall's openings on the front wall plane", () => {
    const { depthCm } = FORMATS.flagship.room;
    for (const opening of openingPlacements(FORMATS.flagship)) {
      expect(opening.position[2]).toBeCloseTo(depthCm / 200);
      expect(opening.position[1]).toBe(0);
    }
  });
});
