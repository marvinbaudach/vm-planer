import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { depthInput, depthInputSize } from "../src/depth/input.ts";
import { plainPng } from "./support/images.ts";

const CHANNEL_MEAN = [0.485, 0.456, 0.406];
const CHANNEL_STD = [0.229, 0.224, 0.225];
const normalised = (byte: number, channel: number): number =>
  (byte / 255 - (CHANNEL_MEAN[channel] ?? 0)) / (CHANNEL_STD[channel] ?? 1);

/** A PNG whose left half is `left` and right half `right`, optionally with an EXIF orientation. */
function leftRightPng(
  width: number,
  height: number,
  left: readonly number[],
  right: readonly number[],
  orientation?: number,
): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const colour = x < width / 2 ? left : right;
      for (let c = 0; c < 3; c += 1) {
        data[(y * width + x) * 3 + c] = colour[c] ?? 0;
      }
    }
  }
  const image = sharp(data, { raw: { width, height, channels: 3 } });
  return (
    orientation === undefined ? image : image.withMetadata({ orientation })
  )
    .png()
    .toBuffer();
}

describe("depthInputSize", () => {
  it.each([
    [2048, 1542, 686, 518],
    [1000, 3000, 350, 1036],
    [518, 518, 518, 518],
  ])("takes %d x %d to %d x %d", (width, height, wantWidth, wantHeight) => {
    expect(depthInputSize(width, height)).toEqual({
      width: wantWidth,
      height: wantHeight,
    });
  });

  it.each([
    [2048, 1],
    [2048, 10],
    [1, 2048],
    [100, 10_000],
  ])("keeps %d x %d within one patch and 1036 px", (width, height) => {
    const size = depthInputSize(width, height);
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(1036);
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(14);
  });
});

describe("depthInput", () => {
  it("resizes a landscape photo to 686 x 518 and a tall portrait one to 350 x 1036", async () => {
    const landscape = await depthInput(await plainPng(2048, 1542, [9, 9, 9]));
    expect([landscape.width, landscape.height]).toEqual([686, 518]);
    expect(landscape.data).toHaveLength(3 * 686 * 518);
    const portrait = await depthInput(await plainPng(1000, 3000, [9, 9, 9]));
    expect([portrait.width, portrait.height]).toEqual([350, 1036]);
  });

  it("writes planar RGB with the ImageNet mean and std taken off", async () => {
    const left = [255, 0, 128];
    const right = [0, 255, 40];
    const { data, width, height } = await depthInput(
      await leftRightPng(140, 140, left, right),
    );
    const cells = width * height;
    expect(cells).toBe(518 * 518);
    const leftCell = 10 * width + 10;
    const rightCell = 10 * width + (width - 10);
    for (const channel of [0, 1, 2]) {
      expect(data[channel * cells + leftCell]).toBeCloseTo(
        normalised(left[channel] ?? 0, channel),
        4,
      );
      expect(data[channel * cells + rightCell]).toBeCloseTo(
        normalised(right[channel] ?? 0, channel),
        4,
      );
    }
    // Interleaved RGB would hold the first cell's green here.
    expect(data[1]).toBeCloseTo(normalised(left[0] ?? 0, 0), 4);
  });

  it("applies the EXIF orientation so the pixels match the displayed size", async () => {
    // Stored 100 x 60, left half red and right half blue; orientation 6
    // turns it to 60 x 100 with the red half on top.
    const { data, width, height } = await depthInput(
      await leftRightPng(100, 60, [255, 0, 0], [0, 0, 255], 6),
    );
    expect(width).toBeLessThan(height);
    const cells = width * height;
    const top = 10 * width + width / 2;
    const bottom = (height - 10) * width + width / 2;
    expect(data[top]).toBeCloseTo(normalised(255, 0), 4);
    expect(data[2 * cells + top]).toBeCloseTo(normalised(0, 2), 4);
    expect(data[bottom]).toBeCloseTo(normalised(0, 0), 4);
    expect(data[2 * cells + bottom]).toBeCloseTo(normalised(255, 2), 4);
  });

  it("flattens transparency on white and drops the alpha channel", async () => {
    const clear = await sharp({
      create: {
        width: 60,
        height: 40,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
    const { data, width, height } = await depthInput(clear);
    expect(data).toHaveLength(3 * width * height);
    for (const channel of [0, 1, 2]) {
      expect(data[channel * width * height]).toBeCloseTo(
        normalised(255, channel),
        4,
      );
    }
  });
});
