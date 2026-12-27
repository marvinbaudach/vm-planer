import { describe, expect, it } from "vitest";
import { MODELS, nearestAspectRatio } from "../src/higgsfield/models.ts";
import { aspectDeviation } from "../src/image/region.ts";
import type { CaseSpec } from "../src/probe/case.ts";
import { planCrop } from "../src/probe/crop-plan.ts";
import { RENDER_BORDER_SNAP_FRACTION } from "../src/wall/config.ts";
import { framedForCrop } from "../src/probe/prompts.ts";

const image = { width: 4000, height: 3000 };
// Region 2.0 : 1 (1200 x 600 px) in the middle of the photo.
const region = { x: 0.3, y: 0.3, width: 0.3, height: 0.2 };
const MARGIN = 0.15;

describe("planCrop", () => {
  it("leaves the margin crop alone when no model has a fixed ratio list", () => {
    const plan = planCrop(region, image, MARGIN, ["grok-imagine"]);
    expect(plan.grownTo).toBeUndefined();
    expect(plan.cropRect).toEqual({
      left: 1020,
      top: 810,
      width: 1560,
      height: 780,
    });
  });

  it("grows the crop to the nearest ratio label of qwen-edit", () => {
    const plan = planCrop(region, image, MARGIN, ["grok-imagine", "qwen-edit"]);
    // 1560 x 780 is exactly 2:1; the nearest labels are 16:9 and 21:9.
    expect(plan.grownTo).toBe("16:9");
    const { cropRect } = plan;
    expect(cropRect.width / cropRect.height).toBeCloseTo(16 / 9, 2);
    expect(
      nearestAspectRatio(cropRect.width / cropRect.height, [
        ...(MODELS["qwen-edit"].aspectRatioLabels ?? []),
      ]),
    ).toBe("16:9");
  });

  it("only ever grows the crop and keeps the region inside it", () => {
    const base = planCrop(region, image, MARGIN, ["grok-imagine"]).cropRect;
    const { cropRect, regionRect } = planCrop(region, image, MARGIN, [
      "qwen-edit",
    ]);
    expect(cropRect.width).toBeGreaterThanOrEqual(base.width);
    expect(cropRect.height).toBeGreaterThanOrEqual(base.height);
    expect(regionRect.left).toBeGreaterThanOrEqual(cropRect.left);
    expect(regionRect.top).toBeGreaterThanOrEqual(cropRect.top);
    expect(regionRect.left + regionRect.width).toBeLessThanOrEqual(
      cropRect.left + cropRect.width,
    );
    expect(regionRect.top + regionRect.height).toBeLessThanOrEqual(
      cropRect.top + cropRect.height,
    );
    expect(cropRect.left + cropRect.width).toBeLessThanOrEqual(image.width);
    expect(cropRect.top + cropRect.height).toBeLessThanOrEqual(image.height);
  });

  it("brings the crop closer to the ratio qwen-edit will answer with", () => {
    const base = planCrop(region, image, MARGIN, ["grok-imagine"]).cropRect;
    const { cropRect, grownTo } = planCrop(region, image, MARGIN, [
      "qwen-edit",
    ]);
    const answer = { width: 16, height: 9 };
    expect(grownTo).toBe("16:9");
    expect(aspectDeviation(answer, cropRect)).toBeLessThan(0.03);
    expect(aspectDeviation(answer, cropRect)).toBeLessThan(
      aspectDeviation(answer, base),
    );
  });

  it("keeps the margin crop when the grown one would leave the photo", () => {
    // The whole photo is 3.3:1; qwen-edit's nearest label 21:9 would need a taller photo.
    const plan = planCrop(
      { x: 0, y: 0, width: 1, height: 1 },
      { width: 1000, height: 300 },
      0,
      ["qwen-edit"],
    );
    expect(plan.grownTo).toBeUndefined();
    expect(plan.cropRect).toEqual({
      left: 0,
      top: 0,
      width: 1000,
      height: 300,
    });
  });

  it("gives the prompt the positions inside the crop that is actually sent", () => {
    const { cropRect, regionRect } = planCrop(region, image, MARGIN, [
      "qwen-edit",
    ]);
    const inner = {
      left: regionRect.left - cropRect.left,
      top: regionRect.top - cropRect.top,
      width: regionRect.width,
      height: regionRect.height,
    };
    const spec = {
      regionWidthMeters: 3,
      fixtures: [
        {
          number: 1,
          type: "rail",
          xPercent: 0,
          widthPercent: 100,
          depth: "wall",
          origin: "added",
        },
      ],
    } as unknown as CaseSpec;
    const framed = framedForCrop(spec, inner, cropRect);
    const fixture = framed.fixtures[0];
    expect(fixture?.xPercent).toBeCloseTo(
      (inner.left / cropRect.width) * 100,
      1,
    );
    expect(fixture?.widthPercent).toBeCloseTo(
      (inner.width / cropRect.width) * 100,
      1,
    );
    expect(framed.regionWidthMeters).toBeCloseTo(
      (3 * cropRect.width) / inner.width,
      1,
    );
  });

  it("takes a thin rest of the photo into the crop and leaves a wide one alone", () => {
    // Region 600 x 1500 px; after the margin 225 px are left below it, 825 px above it.
    const low = { x: 0.4, y: 0.35, width: 0.15, height: 0.5 };
    const { cropRect } = planCrop(low, image, MARGIN, ["grok-imagine"], 0.5);
    expect(cropRect.top + cropRect.height).toBe(image.height);
    expect(cropRect).toMatchObject({ left: 1510, top: 825, width: 780 });
    expect(planCrop(low, image, MARGIN, ["grok-imagine"]).cropRect.height).toBe(
      1950,
    );
  });

  it("still grows a crop that reaches the border to a ratio label", () => {
    const low = { x: 0.4, y: 0.35, width: 0.15, height: 0.5 };
    const { cropRect, grownTo } = planCrop(
      low,
      image,
      MARGIN,
      ["marketing-studio"],
      0.5,
    );
    expect(grownTo).toBeDefined();
    expect(cropRect.top + cropRect.height).toBe(image.height);
    expect(cropRect.width).toBeGreaterThan(780);
  });
  it("takes the whole photo for the frame of the live run whose right edge cut the table", () => {
    // Live run of 2026-11-27: a 950 x 655 px frame in a 2048 x 1360 photo left a 555 px strip on
    // the right, the crop edge cut through a table and a rack, and the seam showed there.
    const photo = { width: 2048, height: 1360 };
    const frame = {
      x: 400 / 2048,
      y: 280 / 1360,
      width: 950 / 2048,
      height: 655 / 1360,
    };
    const { cropRect } = planCrop(
      frame,
      photo,
      MARGIN,
      ["marketing-studio"],
      RENDER_BORDER_SNAP_FRACTION,
    );
    expect(cropRect).toEqual({ left: 0, top: 0, ...photo });
  });
});
