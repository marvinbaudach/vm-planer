import { openImage } from "./open.ts";

const DEFAULT_MAX_SIDE = 2048;

/**
 * Re-encodes any supported image as PNG with the EXIF rotation applied and
 * the longer side capped, so uploads stay small and always carry a known
 * content type. PNG keeps the transparency of cut-out product photos.
 */
export async function toUploadPng(
  bytes: Uint8Array,
  maxSide: number = DEFAULT_MAX_SIDE,
): Promise<Buffer> {
  return (await openImage(bytes))
    .rotate()
    .resize({
      width: maxSide,
      height: maxSide,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();
}
