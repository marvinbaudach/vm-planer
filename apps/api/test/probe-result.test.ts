import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  describeAspectAdjustment,
  processResult,
} from "../src/probe/result.ts";

const png = (width: number, height: number): Promise<Buffer> =>
  sharp({
    create: { width, height, channels: 3, background: { r: 9, g: 9, b: 9 } },
  })
    .png()
    .toBuffer();

const rect = { left: 4, top: 4, width: 30, height: 10 };

describe("processResult", () => {
  it("marks a result of the same shape as not adjusted", async () => {
    const out = await processResult(
      await png(60, 40),
      await png(60, 20),
      rect,
      2,
    );
    expect(out.outputSize).toEqual({ width: 60, height: 20 });
    expect(out.aspectDeviation).toBe(0);
    expect(out.aspectAdjusted).toBe(false);
  });

  it("marks a result more than 3 % off as adjusted", async () => {
    const out = await processResult(
      await png(60, 40),
      await png(30, 20),
      rect,
      2,
    );
    expect(out.aspectDeviation).toBeCloseTo(0.5);
    expect(out.aspectAdjusted).toBe(true);
    expect(describeAspectAdjustment("qwen-edit", out.aspectDeviation)).toMatch(
      /qwen-edit.*50 %/,
    );
  });

  it("does not mark a result 2 % off", async () => {
    const out = await processResult(
      await png(60, 40),
      await png(61, 20),
      rect,
      2,
    );
    expect(out.aspectAdjusted).toBe(false);
  });

  it("rejects a result in a format that is not accepted", async () => {
    const tiff = await sharp(await png(20, 20))
      .tiff()
      .toBuffer();
    await expect(
      processResult(await png(60, 40), tiff, rect, 2),
    ).rejects.toThrow(/Unsupported image format/);
  });
});
