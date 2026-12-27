import sharp from "sharp";

export const THUMBNAIL_WIDTH = 256;
export const THUMBNAIL_HEIGHT = 320;

/** 256x320 WebP, the image fitted inside it on a transparent background. Honours EXIF orientation. */
export async function makeThumbnail(
  input: string | Uint8Array,
): Promise<Uint8Array> {
  return sharp(input)
    .rotate()
    .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp()
    .toBuffer();
}
