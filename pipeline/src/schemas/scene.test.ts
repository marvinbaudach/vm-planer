import { describe, expect, it } from "vitest";
import {
  blenderSpotBlend,
  spotInnerAngleRad,
  spotIntensityCd,
} from "./scene.ts";

const DEG = Math.PI / 180;

/** The inverse as Blender evaluates it: where its smoothstep reaches full intensity. */
function blenderInnerAngleRad(angleDeg: number, blend: number): number {
  const cosHalf = Math.cos(angleDeg * DEG);
  return Math.acos(cosHalf + blend * (1 - cosHalf));
}

describe("spot cone mapping", () => {
  it("gives Blender the same inner angle as three.js", () => {
    for (const angleDeg of [10, 30, 60, 89]) {
      for (const penumbra of [0, 0.1, 0.4, 0.75, 1]) {
        const blend = blenderSpotBlend(angleDeg, penumbra);
        expect(blenderInnerAngleRad(angleDeg, blend)).toBeCloseTo(
          spotInnerAngleRad(angleDeg, penumbra),
          10,
        );
      }
    }
  });

  it("maps the ends of the penumbra range to the ends of the blend range", () => {
    expect(blenderSpotBlend(30, 0)).toBeCloseTo(0, 12);
    expect(blenderSpotBlend(30, 1)).toBeCloseTo(1, 12);
  });

  it("differs from using the penumbra as the blend", () => {
    // The scene of spike 1: a 30 degree half-angle with penumbra 0.4 has its inner cone at 18 degrees.
    expect(spotInnerAngleRad(30, 0.4) / DEG).toBeCloseTo(18, 10);
    expect(blenderSpotBlend(30, 0.4)).toBeCloseTo(0.6347, 4);
  });
});

describe("spotIntensityCd", () => {
  it("is the radiant intensity P / (4 pi) times the multiplier", () => {
    expect(spotIntensityCd(4 * Math.PI, 1)).toBeCloseTo(1, 12);
    expect(spotIntensityCd(600, 0.5)).toBeCloseTo(600 / (8 * Math.PI), 12);
  });
});
