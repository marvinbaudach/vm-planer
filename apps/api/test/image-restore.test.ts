import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { restoreOriginal } from "../src/image/restore.ts";
import type { PixelRect } from "../src/image/region.ts";

const W = 60;
const H = 40;
const FEATHER = 6;
const CHANNELS = 4;

/** A picture whose every pixel differs, `shift` apart from the other one. */
function picture(shift: number): Promise<Buffer> {
  const data = Buffer.alloc(W * H * CHANNELS);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const at = (y * W + x) * CHANNELS;
      data[at] = (x * 3 + shift) % 256;
      data[at + 1] = (y * 5 + shift) % 256;
      data[at + 2] = (x + y + shift) % 256;
      data[at + 3] = 255;
    }
  }
  return sharp(data, { raw: { width: W, height: H, channels: CHANNELS } })
    .png()
    .toBuffer();
}

async function raw(png: Uint8Array): Promise<Buffer> {
  return sharp(png).ensureAlpha().raw().toBuffer();
}

const at = (x: number, y: number): number => (y * W + x) * CHANNELS;

function rgbAt(data: Buffer, x: number, y: number): number[] {
  const i = at(x, y);
  return [data[i] ?? -1, data[i + 1] ?? -1, data[i + 2] ?? -1];
}

const distance = (rect: PixelRect, x: number, y: number): number =>
  Math.hypot(
    Math.max(rect.left - x, x - (rect.left + rect.width - 1), 0),
    Math.max(rect.top - y, y - (rect.top + rect.height - 1), 0),
  );

describe("restoreOriginal", () => {
  const held: PixelRect = { left: 20, top: 10, width: 20, height: 20 };

  it("returns the edited bytes untouched without a held rectangle", async () => {
    const edited = await picture(100);
    const original = await picture(0);
    expect(await restoreOriginal(edited, original, [], [held], FEATHER)).toBe(
      edited,
    );
  });

  it("is the original's pixel inside a held rectangle and the edited one far from it", async () => {
    const edited = await picture(100);
    const original = await picture(0);
    const out = await raw(
      await restoreOriginal(edited, original, [held], [], FEATHER),
    );
    const editedRaw = await raw(edited);
    const originalRaw = await raw(original);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const d = distance(held, x, y);
        if (d === 0) {
          expect(rgbAt(out, x, y)).toEqual(rgbAt(originalRaw, x, y));
        } else if (d >= FEATHER) {
          expect(rgbAt(out, x, y)).toEqual(rgbAt(editedRaw, x, y));
        }
        expect(out[at(x, y) + 3]).toBe(255);
      }
    }
  });

  it("keeps the edited pixel inside a winning rectangle and blends back to the original 6 px away", async () => {
    const edited = await picture(100);
    const original = await picture(0);
    const winning: PixelRect = { left: 28, top: 14, width: 8, height: 8 };
    const out = await raw(
      await restoreOriginal(edited, original, [held], [winning], FEATHER),
    );
    const editedRaw = await raw(edited);
    const originalRaw = await raw(original);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if (distance(winning, x, y) === 0) {
          expect(rgbAt(out, x, y)).toEqual(rgbAt(editedRaw, x, y));
        } else if (
          distance(held, x, y) === 0 &&
          distance(winning, x, y) >= FEATHER
        ) {
          expect(rgbAt(out, x, y)).toEqual(rgbAt(originalRaw, x, y));
        }
      }
    }
  });

  it("lets the weight rise steadily from the edge of the held rectangle outwards", async () => {
    const edited = await picture(100);
    const original = await picture(0);
    const out = await raw(
      await restoreOriginal(edited, original, [held], [], FEATHER),
    );
    const editedRaw = await raw(edited);
    const originalRaw = await raw(original);
    // Row 20, left of the rectangle: the share of the original at each pixel.
    const y = 20;
    const shares = [19, 18, 17, 16, 15, 14].map((x) => {
      const e = editedRaw[at(x, y)] ?? 0;
      const o = originalRaw[at(x, y)] ?? 0;
      return (e - (out[at(x, y)] ?? 0)) / (e - o);
    });
    for (let i = 1; i < shares.length; i += 1) {
      expect(shares[i]).toBeLessThan(shares[i - 1] ?? 0);
    }
    expect(shares[0]).toBeGreaterThan(0.5);
    expect(shares[shares.length - 1]).toBeCloseTo(0, 1);
  });

  it("cuts rectangles that reach past the picture and ignores ones fully outside", async () => {
    const edited = await picture(100);
    const original = await picture(0);
    const out = await raw(
      await restoreOriginal(
        edited,
        original,
        [
          { left: -10, top: -10, width: 25, height: 25 },
          { left: W + 5, top: 0, width: 10, height: 10 },
        ],
        [{ left: W - 5, top: H - 5, width: 20, height: 20 }],
        FEATHER,
      ),
    );
    const originalRaw = await raw(original);
    expect(rgbAt(out, 0, 0)).toEqual(rgbAt(originalRaw, 0, 0));
    expect(rgbAt(out, 14, 14)).toEqual(rgbAt(originalRaw, 14, 14));
    expect(out.length).toBe(W * H * CHANNELS);
  });

  it("gives the same picture however many duplicate or overlapping held rectangles name an area", async () => {
    const edited = await picture(100);
    const original = await picture(0);
    const second: PixelRect = { left: 30, top: 20, width: 20, height: 15 };
    const winning: PixelRect = { left: 28, top: 14, width: 8, height: 8 };
    const once = await raw(
      await restoreOriginal(
        edited,
        original,
        [held, second],
        [winning],
        FEATHER,
      ),
    );
    const repeated = await raw(
      await restoreOriginal(
        edited,
        original,
        [held, second, held, { ...second }, held, second],
        [winning],
        FEATHER,
      ),
    );
    expect(repeated.equals(once)).toBe(true);
    expect(once.equals(await raw(edited))).toBe(false);
  });

  it("refuses pictures of different sizes", async () => {
    const small = await sharp({
      create: { width: 10, height: 10, channels: 3, background: "#000" },
    })
      .png()
      .toBuffer();
    await expect(
      restoreOriginal(small, await picture(0), [held], [], FEATHER),
    ).rejects.toThrow(RangeError);
  });
});
