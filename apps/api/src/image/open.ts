import sharp from "sharp";
import type { Sharp } from "sharp";

/** About 40 megapixels: far above any phone photo, far below a decompression bomb. */
export const MAX_INPUT_PIXELS = 40_000_000;

/** What `metadata().format` says for the formats the probe accepts. */
const ACCEPTED_FORMATS: readonly string[] = ["jpeg", "png", "webp"];
const MEGAPIXEL = 1_000_000;

export type ImageInfo = {
  /** Stored size, before the EXIF orientation is applied. */
  readonly width: number;
  readonly height: number;
  readonly orientation: number | undefined;
};

/**
 * Reads the header and refuses what the probe does not handle: other formats
 * than jpeg, png and webp, and anything above `MAX_INPUT_PIXELS`. sharp's own
 * pixel limit is not applied by `metadata()`, so it is checked here too.
 */
export async function inspectImage(bytes: Uint8Array): Promise<ImageInfo> {
  const meta = await sharp(bytes, {
    limitInputPixels: MAX_INPUT_PIXELS,
  }).metadata();
  const { format, width, height, orientation } = meta;
  if (!ACCEPTED_FORMATS.includes(format)) {
    throw new RangeError(
      `Unsupported image format "${format}": only jpeg, png and webp are accepted`,
    );
  }
  if (width * height > MAX_INPUT_PIXELS) {
    throw new RangeError(
      `Image is too large: ${String(Math.round((width * height) / MEGAPIXEL))} megapixels, the limit is ${String(MAX_INPUT_PIXELS / MEGAPIXEL)}`,
    );
  }
  return { width, height, orientation };
}

/** A sharp pipeline for an input that passed `inspectImage`, with the pixel limit set. */
export async function openImage(bytes: Uint8Array): Promise<Sharp> {
  await inspectImage(bytes);
  return sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS });
}
