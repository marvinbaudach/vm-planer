import { describe, expect, it } from "vitest";
import { cielabLightness } from "../src/color.ts";
import {
  bandOf,
  hangingReferenceHeight,
  rotateY,
  roundCm,
  shelfReferenceHeight,
  tableReferenceHeight,
} from "../src/geometry.ts";

describe("height bands", () => {
  it.each([
    [69.9, "low"],
    [70, "reach"],
    [129.9, "reach"],
    [130, "eye"],
    [170, "eye"],
    [170.1, "high"],
  ] as const)("reference height %s is %s", (height, band) => {
    expect(bandOf(height)).toBe(band);
  });

  it("derives reference heights from fixture geometry", () => {
    expect(hangingReferenceHeight(180)).toBe(135);
    expect(shelfReferenceHeight(125)).toBe(135);
    expect(tableReferenceHeight(80)).toBe(90);
  });
});

describe("cielabLightness", () => {
  it("is 0 for black and 100 for white", () => {
    expect(cielabLightness("#000000")).toBeCloseTo(0, 5);
    expect(cielabLightness("#FFFFFF")).toBeCloseTo(100, 3);
  });

  it("is about 53.6 for mid grey", () => {
    expect(cielabLightness("#808080")).toBeCloseTo(53.6, 1);
  });

  it("uses the linear segment for very dark colours and ignores case and #", () => {
    expect(cielabLightness("#010101")).toBeCloseTo(0.3, 1);
    expect(cielabLightness("b08a5e")).toBeCloseTo(
      cielabLightness("#B08A5E"),
      9,
    );
  });

  it("rejects anything that is not a six digit hex colour", () => {
    expect(() => cielabLightness("red")).toThrow(/hex/);
  });
});

describe("rotateY (three.js convention)", () => {
  it("maps local +X for the four fixture rotations", () => {
    expect(rotateY(1, 0, 0)).toEqual({ x: 1, z: 0 });
    expect(rotateY(1, 0, 90)).toEqual({ x: 0, z: -1 });
    expect(rotateY(1, 0, -90)).toEqual({ x: 0, z: 1 });
    expect(rotateY(1, 0, 180)).toEqual({ x: -1, z: 0 });
  });

  it("maps local +Z (the front) into the room from each wall", () => {
    expect(rotateY(0, 1, 90).x).toBe(1);
    expect(rotateY(0, 1, -90).x).toBe(-1);
    expect(rotateY(0, 1, 180).z).toBe(-1);
  });

  it("handles angles that are not multiples of 90", () => {
    const { x, z } = rotateY(1, 0, 45);
    expect(x).toBeCloseTo(Math.SQRT1_2, 9);
    expect(z).toBeCloseTo(-Math.SQRT1_2, 9);
  });
});

describe("roundCm", () => {
  it("rounds to 0.01 and never returns -0", () => {
    expect(roundCm(1.005 + 1e-9)).toBe(1.01);
    expect(Object.is(roundCm(-0), 0)).toBe(true);
    expect(Object.is(roundCm(-1e-9), 0)).toBe(true);
  });
});
