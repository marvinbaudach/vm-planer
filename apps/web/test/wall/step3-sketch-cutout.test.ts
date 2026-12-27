import { describe, expect, it } from "vitest";
import {
  CLEAR_BELOW,
  SOLID_ABOVE,
  knockOutBackdrop,
  visibleBounds,
} from "../../src/wall/step3/sketch-cutout.ts";

type Rgb = readonly [number, number, number];

const GREY: Rgb = [212, 212, 216];
const RED: Rgb = [180, 30, 30];

/** A `width` by `height` photo of `GREY`, with `paint` choosing another colour for a pixel. */
const photo = (
  width: number,
  height: number,
  paint: (x: number, y: number) => Rgb | undefined = () => undefined,
): Uint8ClampedArray => {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y) ?? GREY;
      rgba.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return rgba;
};

const alphaAt = (
  rgba: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
): number => rgba[(y * width + x) * 4 + 3] ?? -1;

describe("knockOutBackdrop", () => {
  it("makes the plain backdrop transparent and keeps the garment opaque", () => {
    const rgba = photo(10, 10, (x, y) =>
      x >= 3 && x < 7 && y >= 2 && y < 8 ? RED : undefined,
    );
    const out = knockOutBackdrop(rgba, 10, 10);
    expect(alphaAt(out, 10, 0, 0)).toBe(0);
    expect(alphaAt(out, 10, 9, 9)).toBe(0);
    expect(alphaAt(out, 10, 5, 5)).toBe(255);
    expect(out.slice(5 * 40 + 20, 5 * 40 + 23)).toEqual(
      Uint8ClampedArray.from(RED),
    );
  });

  it("leaves the input untouched", () => {
    const rgba = photo(6, 6);
    const before = Uint8ClampedArray.from(rgba);
    knockOutBackdrop(rgba, 6, 6);
    expect(rgba).toEqual(before);
  });

  it("keeps a backdrop-coloured patch the garment encloses", () => {
    const ring = (x: number, y: number): Rgb | undefined => {
      const inside = x >= 4 && x < 11 && y >= 4 && y < 11;
      const hole = x >= 6 && x < 9 && y >= 6 && y < 9;
      return inside && !hole ? RED : undefined;
    };
    const out = knockOutBackdrop(photo(15, 15, ring), 15, 15);
    expect(alphaAt(out, 15, 7, 7)).toBe(255);
    expect(alphaAt(out, 15, 0, 7)).toBe(0);
  });

  it("fades the pixels between the two thresholds", () => {
    const edge = (CLEAR_BELOW + SOLID_ABOVE) / 2;
    const faint: Rgb = [GREY[0] - edge, GREY[1], GREY[2]];
    const out = knockOutBackdrop(
      photo(8, 8, (x) => (x === 4 ? faint : undefined)),
      8,
      8,
    );
    const alpha = alphaAt(out, 8, 4, 4);
    expect(alpha).toBeGreaterThan(100);
    expect(alpha).toBeLessThan(155);
  });

  it("returns a photo smaller than a corner as it is", () => {
    const rgba = photo(2, 2);
    expect(knockOutBackdrop(rgba, 2, 2)).toEqual(rgba);
  });
});

describe("visibleBounds", () => {
  it("is the smallest rectangle round the visible pixels", () => {
    const rgba = photo(10, 10, (x, y) =>
      x >= 3 && x < 7 && y >= 2 && y < 8 ? RED : undefined,
    );
    expect(visibleBounds(knockOutBackdrop(rgba, 10, 10), 10, 10)).toEqual({
      x: 3,
      y: 2,
      width: 4,
      height: 6,
    });
  });

  it("is the whole photo when nothing is visible", () => {
    const out = knockOutBackdrop(photo(10, 6), 10, 6);
    expect(visibleBounds(out, 10, 6)).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 6,
    });
  });
});
