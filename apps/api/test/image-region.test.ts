import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  cropRegion,
  overlaySketch,
  pasteBack,
  readImageSize,
  regionToPixels,
} from "../src/image/region.ts";

const W = 40;
const H = 30;

function solid(
  width: number,
  height: number,
  rgb: [number, number, number],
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

/** A photo whose every pixel differs, so a stray write cannot go unnoticed. */
function gradient(): Promise<Buffer> {
  const data = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const at = (y * W + x) * 3;
      data[at] = (x * 6) % 256;
      data[at + 1] = (y * 8) % 256;
      data[at + 2] = (x + y) % 256;
    }
  }
  return sharp(data, { raw: { width: W, height: H, channels: 3 } })
    .png()
    .toBuffer();
}

async function rgba(png: Uint8Array): Promise<{ data: Buffer; width: number }> {
  const { data, info } = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width };
}

describe("regionToPixels", () => {
  const size = { width: 1000, height: 500 };

  it("maps the region without margin", () => {
    expect(
      regionToPixels({ x: 0.1, y: 0.2, width: 0.5, height: 0.4 }, size, 0),
    ).toEqual({
      left: 100,
      top: 100,
      width: 500,
      height: 200,
    });
  });

  it("grows by a fraction of the region on every side", () => {
    expect(
      regionToPixels({ x: 0.2, y: 0.2, width: 0.4, height: 0.4 }, size, 0.25),
    ).toEqual({
      left: 100,
      top: 50,
      width: 600,
      height: 300,
    });
  });

  it("clamps to the image", () => {
    const rect = regionToPixels(
      { x: 0.05, y: 0.9, width: 0.9, height: 0.1 },
      size,
      0.5,
    );
    expect(rect.left).toBe(0);
    expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.left + rect.width).toBeLessThanOrEqual(size.width);
    expect(rect.top + rect.height).toBe(size.height);
  });

  it("rounds outward and never returns an empty rectangle", () => {
    const rect = regionToPixels(
      { x: 0.999, y: 0.999, width: 0.001, height: 0.001 },
      size,
      0,
    );
    expect(rect.width).toBeGreaterThanOrEqual(1);
    expect(rect.height).toBeGreaterThanOrEqual(1);
    expect(rect.left + rect.width).toBeLessThanOrEqual(size.width);
  });

  it("rejects empty regions and negative margins", () => {
    expect(() =>
      regionToPixels({ x: 0, y: 0, width: 0, height: 1 }, size, 0),
    ).toThrow(RangeError);
    expect(() =>
      regionToPixels({ x: 0, y: 0, width: 1, height: 1 }, size, -1),
    ).toThrow(RangeError);
  });
});

describe("cropRegion and readImageSize", () => {
  it("cuts the rectangle", async () => {
    const photo = await gradient();
    const crop = await cropRegion(photo, {
      left: 5,
      top: 4,
      width: 10,
      height: 6,
    });
    expect(await readImageSize(crop)).toEqual({ width: 10, height: 6 });
    const full = await rgba(photo);
    const cut = await rgba(crop);
    expect(cut.data.subarray(0, 4)).toEqual(
      full.data.subarray((4 * W + 5) * 4, (4 * W + 5) * 4 + 4),
    );
  });
});

describe("pasteBack", () => {
  const rect = { left: 10, top: 8, width: 12, height: 10 };

  it("leaves every pixel outside the rectangle identical and changes the inside", async () => {
    const original = await gradient();
    // A different size on purpose: it has to be scaled to the rectangle.
    const edited = await solid(30, 20, [250, 10, 10]);
    const result = await pasteBack(original, edited, rect, 3);
    const before = await rgba(original);
    const after = await rgba(result);
    expect(after.data.length).toBe(before.data.length);

    let changedInside = 0;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const at = (y * W + x) * 4;
        const same = before.data
          .subarray(at, at + 4)
          .equals(after.data.subarray(at, at + 4));
        const inside =
          x >= rect.left &&
          x < rect.left + rect.width &&
          y >= rect.top &&
          y < rect.top + rect.height;
        if (!inside)
          expect(same, `pixel ${String(x)},${String(y)} changed`).toBe(true);
        else if (!same) changedInside += 1;
      }
    }
    expect(changedInside).toBeGreaterThan(rect.width * rect.height * 0.9);
  });

  it("is fully replaced in the middle and blended at the edge", async () => {
    const original = await solid(W, H, [0, 0, 0]);
    const edited = await solid(rect.width, rect.height, [200, 100, 50]);
    const out = await rgba(await pasteBack(original, edited, rect, 4));
    const pixel = (x: number, y: number): number[] => {
      const at = (y * W + x) * 4;
      return [...out.data.subarray(at, at + 3)];
    };
    expect(pixel(rect.left + 6, rect.top + 5)).toEqual([200, 100, 50]);
    const edge = pixel(rect.left, rect.top + 5);
    expect(edge[0]).toBeGreaterThan(0);
    expect(edge[0]).toBeLessThan(200);
  });

  it("does not fade along image borders", async () => {
    const original = await solid(W, H, [0, 0, 0]);
    const full = { left: 0, top: 0, width: W, height: H };
    const out = await rgba(
      await pasteBack(original, await solid(W, H, [90, 90, 90]), full, 5),
    );
    expect([...out.data.subarray(0, 3)]).toEqual([90, 90, 90]);
  });

  describe("with a shape", () => {
    const big = { left: 4, top: 3, width: 32, height: 24 };
    // An L in fractions of the rectangle: its lower left quarter is cut out.
    const L_SHAPE = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0.5, 1],
      [0.5, 0.5],
      [0, 0.5],
    ] as const;
    const inL = (x: number, y: number): boolean => {
      const px = (x - big.left) / big.width;
      const py = (y - big.top) / big.height;
      return px >= 0 && px < 1 && py >= 0 && py < 1 && (px >= 0.5 || py < 0.5);
    };

    it("leaves every pixel outside the shape the original's, byte for byte", async () => {
      const original = await gradient();
      const edited = await solid(big.width, big.height, [250, 10, 10]);
      const before = await rgba(original);
      const after = await rgba(
        await pasteBack(original, edited, big, 3, L_SHAPE),
      );
      let changedInside = 0;
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          const at = (y * W + x) * 4;
          const same = before.data
            .subarray(at, at + 4)
            .equals(after.data.subarray(at, at + 4));
          if (!inL(x, y)) {
            expect(same, `pixel ${String(x)},${String(y)} changed`).toBe(true);
          } else if (!same) {
            changedInside += 1;
          }
        }
      }
      expect(changedInside).toBeGreaterThan(0);
    });

    it("takes the edited pixel 10 px inside the shape and fades at its edge", async () => {
      const original = await solid(W, H, [0, 0, 0]);
      const edited = await solid(big.width, big.height, [250, 10, 10]);
      const out = await rgba(
        await pasteBack(original, edited, big, 3, L_SHAPE),
      );
      const pixel = (x: number, y: number): number[] => {
        const at = (y * W + x) * 4;
        return [...out.data.subarray(at, at + 3)];
      };
      // The cut-out's vertical edge is at x = 20; 10 px right of it, 6 px from the right side.
      expect(pixel(30, 21)).toEqual([250, 10, 10]);
      const edge = pixel(20, 21);
      expect(edge[0]).toBeGreaterThan(0);
      expect(edge[0]).toBeLessThan(250);
      expect(pixel(19, 21)).toEqual([0, 0, 0]);
    });

    it("does not fade along an image border the shape lies on", async () => {
      const original = await solid(W, H, [0, 0, 0]);
      const full = { left: 0, top: 0, width: W, height: H };
      const out = await rgba(
        await pasteBack(
          original,
          await solid(W, H, [90, 90, 90]),
          full,
          5,
          L_SHAPE,
        ),
      );
      expect([...out.data.subarray(0, 3)]).toEqual([90, 90, 90]);
    });
  });

  it("rejects a rectangle outside the photo", async () => {
    const original = await solid(W, H, [0, 0, 0]);
    await expect(
      pasteBack(
        original,
        original,
        { left: 35, top: 0, width: 10, height: 5 },
        2,
      ),
    ).rejects.toThrow(RangeError);
  });
});

describe("overlaySketch", () => {
  it("draws the sketch at the offset and nothing elsewhere", async () => {
    const base = await solid(W, H, [255, 255, 255]);
    const sketch = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const out = await rgba(
      await overlaySketch(base, sketch, {
        left: 10,
        top: 5,
        width: 8,
        height: 6,
      }),
    );
    const at = (x: number, y: number): number[] => {
      const i = (y * W + x) * 4;
      return [...out.data.subarray(i, i + 3)];
    };
    expect(at(12, 7)).toEqual([0, 0, 0]);
    expect(at(9, 7)).toEqual([255, 255, 255]);
    expect(at(18, 7)).toEqual([255, 255, 255]);
  });
});
