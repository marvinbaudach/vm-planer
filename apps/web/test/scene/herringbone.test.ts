import { describe, expect, it } from "vitest";
import {
  herringboneTileCm,
  herringbonePlanks,
  type HerringboneSpec,
  type Plank,
} from "../../src/scene/room/herringbone.ts";

const SPEC: HerringboneSpec = {
  plankWidthCm: 9,
  plankLengthCm: 54,
  periods: 3,
  seed: 7,
};
const SAMPLES = 120;

/** Is the point inside the plank's rotated rectangle, with the plank shifted by (dx, dy)? */
function covers(plank: Plank, x: number, y: number, dx: number, dy: number) {
  const px = x - plank.centerXCm - dx;
  const py = y - plank.centerYCm - dy;
  const cos = Math.cos(-plank.angleRad);
  const sin = Math.sin(-plank.angleRad);
  const along = px * cos - py * sin;
  const across = px * sin + py * cos;
  return (
    Math.abs(along) < plank.lengthCm / 2 && Math.abs(across) < plank.widthCm / 2
  );
}

describe("herringbonePlanks", () => {
  it("is deterministic", () => {
    expect(herringbonePlanks(SPEC)).toStrictEqual(herringbonePlanks(SPEC));
  });

  it("changes its tones, and only its tones, with the seed", () => {
    const [a, b] = [
      herringbonePlanks(SPEC),
      herringbonePlanks({ ...SPEC, seed: 8 }),
    ];
    expect(a.map((p) => p.centerXCm)).toStrictEqual(b.map((p) => p.centerXCm));
    expect(a.map((p) => p.tone)).not.toStrictEqual(b.map((p) => p.tone));
  });

  it("holds the planks a tile of that size has room for", () => {
    const tile = herringboneTileCm(SPEC);
    const planks = herringbonePlanks(SPEC);
    expect(planks).toHaveLength(
      Math.round((tile * tile) / (SPEC.plankWidthCm * SPEC.plankLengthCm)),
    );
    for (const plank of planks) {
      expect(plank.centerXCm).toBeGreaterThanOrEqual(0);
      expect(plank.centerXCm).toBeLessThan(tile);
      expect(plank.centerYCm).toBeGreaterThanOrEqual(0);
      expect(plank.centerYCm).toBeLessThan(tile);
      expect(plank.tone).toBeGreaterThanOrEqual(0);
      expect(plank.tone).toBeLessThan(1);
    }
  });

  it("tiles the plane without a gap or an overlap, seams included", () => {
    const tile = herringboneTileCm(SPEC);
    const planks = herringbonePlanks(SPEC);
    const shifts = [-tile, 0, tile];
    for (let i = 0; i < SAMPLES; i += 1) {
      for (let j = 0; j < SAMPLES; j += 1) {
        // An offset that keeps the samples off every plank edge.
        const x = ((i + 0.37) / SAMPLES) * tile;
        const y = ((j + 0.61) / SAMPLES) * tile;
        const hits = planks.reduce(
          (count, plank) =>
            count +
            shifts.reduce(
              (inner, dx) =>
                inner +
                shifts.filter((dy) => covers(plank, x, y, dx, dy)).length,
              0,
            ),
          0,
        );
        expect(hits).toBe(1);
      }
    }
  });

  it("alternates the two plank directions in equal numbers", () => {
    const planks = herringbonePlanks(SPEC);
    const rising = planks.filter((p) => p.angleRad > 0).length;
    expect(rising).toBe(planks.length / 2);
  });

  it("rejects a plank that is not a whole number of widths long", () => {
    expect(() => herringbonePlanks({ ...SPEC, plankLengthCm: 50 })).toThrow(
      /whole number/,
    );
  });
});
