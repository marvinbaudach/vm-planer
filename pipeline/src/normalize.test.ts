import { beforeAll, describe, expect, it } from "vitest";
import { checkGlb } from "./check.ts";
import { inspectGlb } from "./inspect.ts";
import { normalizeGlb } from "./normalize.ts";
import {
  buildSyntheticGarment,
  type SyntheticGarmentOptions,
} from "./synthetic-garment.ts";

const BIG_GARMENT: SyntheticGarmentOptions = {
  columns: 200,
  rows: 200,
  texturePx: 4096,
  offsetM: [3, -2, 1.5],
  scale: 2.5,
  color: [0.4, 0.2, 0.1],
  heightM: 0.8,
  halfWidthM: 0.25,
  flare: 0.3,
};

describe("synthetic garment through normalize and check", () => {
  let raw: Uint8Array;

  beforeAll(async () => {
    raw = await buildSyntheticGarment(BIG_GARMENT);
  });

  it("is built to be over budget", async () => {
    const stats = await inspectGlb(raw);
    expect(stats.triangles).toBeGreaterThan(75_000);
    expect(stats.textures[0]).toMatchObject({
      width: 4096,
      height: 4096,
      mimeType: "image/png",
    });
  });

  it("fails check with the expected violations before normalize", async () => {
    const report = await checkGlb(raw, "raw.glb", "outerwear");
    const text = report.violations.join("\n");
    expect(text).toMatch(/triangles exceed/);
    expect(text).toMatch(/4096x4096, limit 2048/);
    expect(text).toMatch(/not WebP/);
    expect(text).toMatch(/bbox top/);
    expect(text).toMatch(/bbox centre/);
    expect(text).toMatch(/height .* is not within/);
    expect(text).toMatch(/lack KHR_materials_sheen/);
  });

  it("passes check after normalize and meets the budget", async () => {
    const { glb, summary } = await normalizeGlb(raw, {
      id: "synthetic",
      category: "outerwear",
    });
    const report = await checkGlb(glb, "normalized.glb");
    expect(report.violations).toEqual([]);
    expect(report.category).toBe("outerwear");
    expect(summary.triangles).toBeLessThanOrEqual(30_000);
    expect(summary.bboxCm.size[1]).toBeCloseTo(100, 1);
    expect(summary.bboxCm.max[1]).toBeCloseTo(0, 1);
    expect(summary.bboxCm.center[0]).toBeCloseTo(0, 1);
    expect(summary.bboxCm.center[2]).toBeCloseTo(0, 1);
    expect(summary.textures).toEqual([
      expect.objectContaining({
        width: 2048,
        height: 2048,
        mimeType: "image/webp",
      }),
    ]);
  });

  it("does not modify its input", async () => {
    const before = raw.slice();
    await normalizeGlb(raw, { id: "synthetic", category: "dress" });
    expect(raw).toEqual(before);
  });

  it("scales to each category length", async () => {
    const dress = await normalizeGlb(raw, { id: "d", category: "dress" });
    expect(dress.summary.bboxCm.size[1]).toBeCloseTo(115, 1);
  });

  it("applies the per-asset rotation before scaling", async () => {
    const upright = await normalizeGlb(raw, { id: "u", category: "top" });
    const turned = await normalizeGlb(raw, {
      id: "t",
      category: "top",
      rotateDeg: [0, 0, 90],
    });
    expect(turned.summary.bboxCm.size[1]).toBeCloseTo(72, 1);
    expect(turned.summary.bboxCm.size[0]).not.toBeCloseTo(
      upright.summary.bboxCm.size[0],
      0,
    );
  });

  it("fails check when the category contradicts the stored one by length", async () => {
    const { glb } = await normalizeGlb(raw, {
      id: "synthetic",
      category: "knit",
    });
    const report = await checkGlb(glb, "knit.glb", "dress");
    expect(report.violations.join("\n")).toMatch(/height .* is not within/);
  });
});
