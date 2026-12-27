import sharp from "sharp";

export type Rgb = readonly [number, number, number];

/** A plain-coloured image made with sharp, so no test depends on a photo file. */
export function plainPng(
  width: number,
  height: number,
  rgb: Rgb,
): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: rgb[0], g: rgb[1], b: rgb[2] },
    },
  })
    .png()
    .toBuffer();
}

/**
 * A PNG with a pattern that differs from pixel to pixel, so that a test can
 * tell a pasted-over pixel from an untouched one.
 */
export function gradientPng(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 3;
      data[at] = x % 256;
      data[at + 1] = y % 256;
      data[at + 2] = (x + y) % 256;
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

/** A JPEG stored `width` x `height` that carries the EXIF orientation tag. */
export function jpegWithOrientation(
  width: number,
  height: number,
  orientation: number,
): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 40, b: 40 },
    },
  })
    .jpeg()
    .withMetadata({ orientation })
    .toBuffer();
}

/** Decoded RGBA, for comparing pixels. */
export async function rgba(
  bytes: Uint8Array,
): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(bytes)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** A multipart body with the given parts; the content type is left to `Request`. */
export function formOf(
  parts: Readonly<Record<string, string | Uint8Array | undefined>>,
  fileType = "image/png",
): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(parts)) {
    if (value === undefined) continue;
    form.append(
      name,
      typeof value === "string"
        ? value
        : new File([value], `${name}.bin`, {
            type: fileType,
          }),
    );
  }
  return form;
}
