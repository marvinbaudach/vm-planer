import { FORMATS, type Vec3 } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { trackBars } from "../../src/scene/room/track-bars.ts";

const at = (x: number, z: number): Vec3 => ({ x, y: 395, z });

describe("trackBars", () => {
  it("puts collinear spots on one bar that reaches past the outer two", () => {
    const [bar, ...rest] = trackBars([
      at(-200, -385),
      at(-80, -385),
      at(40, -385),
    ]);
    expect(rest).toHaveLength(0);
    expect(bar?.heads.map((head) => head.index)).toStrictEqual([0, 1, 2]);
    expect(bar?.centerX).toBeCloseTo(-80);
    expect(bar?.centerZ).toBeCloseTo(-385);
    expect(bar?.lengthCm).toBeGreaterThan(240);
    expect(bar?.angleRad).toBeCloseTo(0);
  });

  it("lets a spot a few centimetres off the line share its bar and sit on it", () => {
    const [bar, ...rest] = trackBars([
      at(0, -385),
      at(100, -385),
      at(300, -400),
    ]);
    expect(rest).toHaveLength(0);
    expect(bar?.heads.at(-1)?.z).toBeCloseTo(-385);
  });

  it("splits spots on one line that are too far apart", () => {
    expect(
      trackBars([at(-585, -356), at(-480, -356), at(480, -356), at(585, -356)]),
    ).toHaveLength(2);
  });

  it("runs a bar along the wall it serves", () => {
    const [bar] = trackBars([at(585, -356), at(585, -243)]);
    expect(Math.abs(Math.sin(bar?.angleRad ?? 0))).toBeCloseTo(1);
  });

  it("does not join two spots on a diagonal, which no track runs along", () => {
    expect(trackBars([at(-335, -100), at(-100, 0)])).toHaveLength(2);
  });

  it("gives a lone spot a short stub", () => {
    const [bar, ...rest] = trackBars([at(10, 20)]);
    expect(rest).toHaveLength(0);
    expect(bar?.heads).toHaveLength(1);
    expect(bar?.lengthCm).toBeCloseTo(60);
  });

  it("is deterministic and empty for no spots", () => {
    const spots = [at(0, 0), at(100, 0), at(0, 400)];
    expect(trackBars(spots)).toStrictEqual(trackBars(spots));
    expect(trackBars([])).toStrictEqual([]);
  });

  for (const format of Object.values(FORMATS)) {
    it(`${format.id}: every spot is on exactly one bar, and the heads are on their bars`, () => {
      const positions = format.ceilingTrack.positions;
      const bars = trackBars(positions);
      const seen = bars.flatMap((bar) => bar.heads.map((head) => head.index));
      expect(seen.toSorted((a, b) => a - b)).toStrictEqual(
        positions.map((_, index) => index),
      );
      for (const bar of bars) {
        for (const head of bar.heads) {
          const along =
            (head.x - bar.centerX) * Math.cos(bar.angleRad) +
            (head.z - bar.centerZ) * Math.sin(bar.angleRad);
          expect(Math.abs(along)).toBeLessThanOrEqual(bar.lengthCm / 2);
          const across =
            -(head.x - bar.centerX) * Math.sin(bar.angleRad) +
            (head.z - bar.centerZ) * Math.cos(bar.angleRad);
          expect(Math.abs(across)).toBeLessThan(0.01);
        }
      }
    });
  }

  it("flagship: the five back-wall spots share one bar", () => {
    const positions = FORMATS.flagship.ceilingTrack.positions.slice(0, 5);
    expect(trackBars(positions)).toHaveLength(1);
  });
});
