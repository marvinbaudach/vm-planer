import type { Region } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { FRONT_DROP } from "../../src/wall/step2/geometry.ts";
import { VIEW_MARGIN, viewAspect, viewOf } from "../../src/wall/step2/view.ts";

const REGION: Region = { x: 0.3, y: 0.2, width: 0.4, height: 0.5 };

describe("viewOf", () => {
  it("is the frame with the margin on the left, right and top", () => {
    const view = viewOf(REGION);
    expect(view.x).toBeCloseTo(0.3 - VIEW_MARGIN, 12);
    expect(view.y).toBeCloseTo(0.2 - VIEW_MARGIN, 12);
    expect(view.width).toBeCloseTo(0.4 + 2 * VIEW_MARGIN, 12);
    expect(VIEW_MARGIN).toBeGreaterThanOrEqual(0.06);
    expect(VIEW_MARGIN).toBeLessThanOrEqual(0.08);
  });

  it("keeps room below the frame for a fixture in front, which reaches FRONT_DROP of the frame's height under it", () => {
    const view = viewOf(REGION);
    const below = view.y + view.height - (REGION.y + REGION.height);
    expect(below).toBeGreaterThanOrEqual(FRONT_DROP * REGION.height);
    expect(below).toBeGreaterThanOrEqual(VIEW_MARGIN);
  });

  it("takes at least the margin below a low frame, and more below a tall one", () => {
    const low = viewOf({ x: 0, y: 0, width: 0.5, height: 0.1 });
    expect(low.height).toBeCloseTo(0.1 + 2 * VIEW_MARGIN, 12);
    const tall = viewOf({ x: 0, y: 0, width: 0.5, height: 0.9 });
    expect(tall.height).toBeGreaterThan(0.9 + 2 * VIEW_MARGIN);
  });

  it("slides back into the photo sideways when it fits there, keeping the frame inside", () => {
    const right = viewOf({ x: 0.55, y: 0.2, width: 0.45, height: 0.5 });
    expect(right.x + right.width).toBeCloseTo(1, 12);
    expect(right.x).toBeGreaterThan(0);
    expect(right.x).toBeLessThanOrEqual(0.55);
    const left = viewOf({ x: 0, y: 0.2, width: 0.45, height: 0.5 });
    expect(left.x).toBe(0);
    expect(left.x + left.width).toBeGreaterThanOrEqual(0.45);
  });

  it("is not cut to the photo otherwise: a frame as wide as the photo, or at the bottom, keeps its margin", () => {
    const wide = viewOf({ x: 0, y: 0, width: 1, height: 1 });
    expect(wide.x).toBeLessThan(0);
    expect(wide.x + wide.width).toBeGreaterThan(1);
    expect(wide.y).toBeLessThan(0);
    expect(wide.y + wide.height).toBeGreaterThan(1);
    const low = viewOf({ x: 0.2, y: 0.5, width: 0.4, height: 0.5 });
    expect(low.y + low.height).toBeGreaterThan(1);
  });

  it("does not change its input", () => {
    const region = Object.freeze({ ...REGION });
    expect(() => viewOf(region)).not.toThrow();
  });
});

describe("viewAspect", () => {
  it("is the view's ratio in pixels: its ratio in fractions times the photo's", () => {
    const view = { x: 0, y: 0, width: 0.5, height: 0.25 };
    expect(viewAspect(view, 1.6)).toBeCloseTo(3.2, 12);
    expect(viewAspect({ ...view, height: 0.5 }, 2)).toBeCloseTo(2, 12);
  });

  it("makes the stage's pixel ratio equal the shown part's: a point of the photo keeps its place", () => {
    const photoAspect = 740 / 560;
    const view = viewOf(REGION);
    const stageWidth = 800;
    const stageHeight = stageWidth / viewAspect(view, photoAspect);
    // The photo layer is 1 / view.width of the stage wide and 1 / view.height high.
    const photoWidth = stageWidth / view.width;
    const photoHeight = stageHeight / view.height;
    expect(photoWidth / photoHeight).toBeCloseTo(photoAspect, 9);
  });
});
