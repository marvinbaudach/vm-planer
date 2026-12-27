import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_INPUT_PIXELS } from "../src/image/open.ts";
import { toUploadPng } from "../src/image/prepare.ts";
import {
  aspectDeviation,
  cropRegion,
  growToAspectRatio,
  pasteBack,
  readImageSize,
  resizeTo,
} from "../src/image/region.ts";

const RED = { r: 230, g: 20, b: 20 };
const BLUE = { r: 20, g: 20, b: 230 };
const GREEN = { r: 20, g: 230, b: 20 };
const BLACK = { r: 0, g: 0, b: 0 };

type Rgb = { r: number; g: number; b: number };

/** Vertical stripes of the given colours, each `stripeWidth` wide, as a PNG. */
function stripes(
  colours: readonly Rgb[],
  stripeWidth: number,
  height: number,
): Promise<Buffer> {
  const width = stripeWidth * colours.length;
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const colour = colours[Math.floor(x / stripeWidth)] ?? BLACK;
      data.set([colour.r, colour.g, colour.b], (y * width + x) * 3);
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

async function solid(width: number, height: number, rgb: Rgb): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: rgb },
  })
    .png()
    .toBuffer();
}

/**
 * Stored 30x20, left half red, right half blue, EXIF orientation 6 (rotate 90
 * degrees clockwise): shown as 20x30 with red on top and blue below.
 */
async function exifPhoto(): Promise<Buffer> {
  const stored = await stripes([RED, BLUE], 15, 20);
  const bytes = await sharp(stored)
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 95 })
    .toBuffer();
  // The fixture is worthless if the orientation did not survive.
  expect((await sharp(bytes).metadata()).orientation).toBe(6);
  return bytes;
}

async function pixel(
  png: Uint8Array,
  x: number,
  y: number,
): Promise<readonly number[]> {
  const { data, info } = await sharp(png)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * 3;
  return [...data.subarray(at, at + 3)];
}

const isRed = (rgb: readonly number[]): boolean =>
  (rgb[0] ?? 0) > 180 && (rgb[2] ?? 255) < 80;
const isBlue = (rgb: readonly number[]): boolean =>
  (rgb[2] ?? 0) > 180 && (rgb[0] ?? 255) < 80;
const isGreen = (rgb: readonly number[]): boolean =>
  (rgb[1] ?? 0) > 180 && (rgb[0] ?? 255) < 80;

describe("EXIF orientation (C4)", () => {
  it("readImageSize reports the displayed size", async () => {
    expect(await readImageSize(await exifPhoto())).toEqual({
      width: 20,
      height: 30,
    });
  });

  it("cropRegion cuts from the displayed image", async () => {
    const crop = await cropRegion(await exifPhoto(), {
      left: 0,
      top: 0,
      width: 20,
      height: 10,
    });
    expect(await readImageSize(crop)).toEqual({ width: 20, height: 10 });
    expect(isRed(await pixel(crop, 10, 5))).toBe(true);
  });

  it("pasteBack applies the orientation of the edited image", async () => {
    const original = await solid(40, 40, BLACK);
    const rect = { left: 5, top: 5, width: 20, height: 30 };
    const out = await pasteBack(original, await exifPhoto(), rect, 0);
    expect(isRed(await pixel(out, 15, 8))).toBe(true);
    expect(isBlue(await pixel(out, 15, 32))).toBe(true);
  });

  it("pasteBack applies the orientation of the original", async () => {
    const out = await pasteBack(
      await exifPhoto(),
      await solid(20, 10, GREEN),
      { left: 0, top: 10, width: 20, height: 10 },
      0,
    );
    expect(await readImageSize(out)).toEqual({ width: 20, height: 30 });
    expect(isRed(await pixel(out, 10, 3))).toBe(true);
    expect(isBlue(await pixel(out, 10, 27))).toBe(true);
  });
});

describe("a result of another shape (A3)", () => {
  // 60x20 (ratio 3): red edges, a wide green middle.
  const wide = (): Promise<Buffer> =>
    stripes([RED, GREEN, GREEN, GREEN, RED], 12, 20);
  const rect = { left: 4, top: 4, width: 12, height: 10 };

  it("measures the deviation", () => {
    expect(
      aspectDeviation({ width: 60, height: 20 }, { width: 12, height: 10 }),
    ).toBeCloseTo(1.5);
    expect(
      aspectDeviation({ width: 100, height: 50 }, { width: 100, height: 50 }),
    ).toBe(0);
  });

  it("pasteBack crops to the centre instead of stretching", async () => {
    const out = await pasteBack(
      await solid(30, 30, BLACK),
      await wide(),
      rect,
      0,
    );
    // Stretched, the edge column would be red; cropped, it is the green middle.
    expect(isGreen(await pixel(out, rect.left, rect.top + 5))).toBe(true);
    expect(isGreen(await pixel(out, rect.left + 11, rect.top + 5))).toBe(true);
  });

  it("resizeTo follows the same rule", async () => {
    const out = await resizeTo(await wide(), { width: 12, height: 10 });
    expect(await readImageSize(out)).toEqual({ width: 12, height: 10 });
    expect(isGreen(await pixel(out, 0, 5))).toBe(true);
  });

  it("still stretches a result within the tolerance", async () => {
    // 60x20 against 61x20: about 1.7 % off, below the 3 % tolerance.
    const out = await resizeTo(await wide(), { width: 61, height: 20 });
    expect(isRed(await pixel(out, 0, 5))).toBe(true);
    expect(isRed(await pixel(out, 60, 5))).toBe(true);
  });
});

describe("growToAspectRatio (A3)", () => {
  const image = { width: 1000, height: 500 };
  const rect = { left: 400, top: 200, width: 100, height: 50 };

  it("widens a too narrow rectangle around its centre", () => {
    expect(growToAspectRatio(rect, image, 3)).toEqual({
      left: 375,
      top: 200,
      width: 150,
      height: 50,
    });
  });

  it("heightens a too wide rectangle", () => {
    expect(growToAspectRatio(rect, image, 1)).toEqual({
      left: 400,
      top: 175,
      width: 100,
      height: 100,
    });
  });

  it("shifts back inside the photo and keeps the original area covered", () => {
    const edge = { left: 0, top: 0, width: 100, height: 50 };
    const grown = growToAspectRatio(edge, image, 4);
    expect(grown).toEqual({ left: 0, top: 0, width: 200, height: 50 });
    const right = { left: 900, top: 450, width: 100, height: 50 };
    const grownRight = growToAspectRatio(right, image, 1);
    expect(grownRight.left + grownRight.width).toBe(image.width);
    expect(grownRight.top + grownRight.height).toBe(image.height);
    expect(grownRight.top).toBeLessThanOrEqual(right.top);
    expect(grownRight.left).toBeLessThanOrEqual(right.left);
  });

  it("leaves the rectangle alone when the grown one would not fit", () => {
    expect(growToAspectRatio(rect, { width: 120, height: 500 }, 3)).toBe(rect);
  });

  it("leaves a rectangle that already has the ratio", () => {
    expect(growToAspectRatio(rect, image, 2)).toBe(rect);
  });
});

describe("input limits (B4)", () => {
  it("refuses a format other than jpeg, png and webp", async () => {
    const tiff = await sharp({
      create: { width: 8, height: 8, channels: 3, background: RED },
    })
      .tiff()
      .toBuffer();
    await expect(readImageSize(tiff)).rejects.toThrow(
      /Unsupported image format/,
    );
    await expect(toUploadPng(tiff)).rejects.toThrow(/Unsupported image format/);
    await expect(
      pasteBack(
        await solid(20, 20, BLACK),
        tiff,
        { left: 0, top: 0, width: 5, height: 5 },
        0,
      ),
    ).rejects.toThrow(/Unsupported image format/);
  });

  it("accepts webp", async () => {
    const webp = await sharp({
      create: { width: 8, height: 6, channels: 3, background: RED },
    })
      .webp()
      .toBuffer();
    expect(await readImageSize(webp)).toEqual({ width: 8, height: 6 });
  });

  it("refuses an image above the pixel limit before decoding it", async () => {
    const side = Math.ceil(Math.sqrt(MAX_INPUT_PIXELS)) + 1;
    const huge = await sharp({
      create: { width: side, height: side, channels: 3, background: RED },
    })
      .png({ compressionLevel: 1 })
      .toBuffer();
    await expect(readImageSize(huge)).rejects.toThrow(
      /exceeds pixel limit|too large/,
    );
    await expect(toUploadPng(huge)).rejects.toThrow(
      /exceeds pixel limit|too large/,
    );
  }, 60_000);
});
