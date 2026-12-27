import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { makeThumbnail } from "./thumbnail.ts";

describe("makeThumbnail", () => {
  it("writes a 256x320 WebP with a transparent background", async () => {
    const source = await sharp({
      create: { width: 800, height: 400, channels: 3, background: "#cc3333" },
    })
      .png()
      .toBuffer();
    const thumbnail = await makeThumbnail(source);
    const meta = await sharp(thumbnail).metadata();
    expect(meta).toMatchObject({
      format: "webp",
      width: 256,
      height: 320,
      hasAlpha: true,
    });
    const { data } = await sharp(thumbnail)
      .raw()
      .ensureAlpha()
      .toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0);
  });

  it("applies the EXIF orientation before fitting", async () => {
    // Stored 400x200 and tagged orientation 6 (rotate 90 degrees): it displays as 200x400.
    const source = await sharp({
      create: { width: 400, height: 200, channels: 3, background: "#3366cc" },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const thumbnail = await makeThumbnail(source);
    const { data, info } = await sharp(thumbnail)
      .raw()
      .ensureAlpha()
      .toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number): number =>
      data[(y * info.width + x) * info.channels + 3] ?? -1;
    // Upright (160 wide, 320 tall) it fills the middle columns and leaves the sides empty.
    expect(alphaAt(128, 4)).toBe(255);
    expect(alphaAt(128, 316)).toBe(255);
    expect(alphaAt(10, 160)).toBe(0);
    expect(alphaAt(245, 160)).toBe(0);
  });
});
