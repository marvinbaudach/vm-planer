import { describe, expect, it } from "vitest";
import { kelvinToHex, kelvinToRgb } from "../../src/scene/lighting/kelvin.ts";

describe("kelvinToRgb", () => {
  it("is warmer at 3000 K than at 5500 K: more red relative to blue", () => {
    const warm = kelvinToRgb(3000);
    const neutral = kelvinToRgb(5500);
    expect(warm.r / warm.b).toBeGreaterThan(neutral.r / neutral.b);
    expect(warm.b).toBeLessThan(neutral.b);
  });

  it("gives the known values of the approximation at 3000 K and 5500 K", () => {
    const warm = kelvinToRgb(3000);
    expect(warm.r).toBe(1);
    expect(warm.g).toBeCloseTo(0.695, 2);
    expect(warm.b).toBeCloseTo(0.431, 2);
    const neutral = kelvinToRgb(5500);
    expect(neutral.r).toBe(1);
    expect(neutral.g).toBeCloseTo(0.931, 2);
    expect(neutral.b).toBeCloseTo(0.872, 2);
  });

  it("is white at 6600 K and keeps every channel in 0..1 at the limits", () => {
    expect(kelvinToRgb(6600)).toEqual({ r: 1, g: 1, b: 1 });
    for (const kelvin of [0, 1000, 40000, 100000]) {
      const { r, g, b } = kelvinToRgb(kelvin);
      for (const channel of [r, g, b]) {
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("kelvinToHex", () => {
  it("formats a #rrggbb string", () => {
    expect(kelvinToHex(6600)).toBe("#ffffff");
    expect(kelvinToHex(3000)).toBe("#ffb16e");
    expect(kelvinToHex(5500)).toBe("#ffedde");
  });
});
