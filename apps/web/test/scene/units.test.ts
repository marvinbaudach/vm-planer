import { FORMATS, rotateY, type Fixture } from "@vm-planner/core";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  cmToM,
  degToRad,
  fixtureTransform,
  vec3ToMeters,
} from "../../src/scene/units.ts";

const ALL_FIXTURES: Fixture[] = Object.values(FORMATS).flatMap(
  (format) => format.fixtures,
);

describe("units", () => {
  it("converts centimetres to metres on every axis", () => {
    expect(cmToM(250)).toBeCloseTo(2.5, 10);
    expect(vec3ToMeters({ x: -100, y: 180, z: 45 })).toEqual([-1, 1.8, 0.45]);
  });

  it("converts degrees to radians", () => {
    expect(degToRad(180)).toBeCloseTo(Math.PI, 10);
    expect(degToRad(-90)).toBeCloseTo(-Math.PI / 2, 10);
  });

  it("rotates a local offset exactly like core's rotateY", () => {
    for (const fixture of ALL_FIXTURES) {
      const { rotationY } = fixtureTransform(fixture);
      const local = new Vector3(37, 0, 12);
      const threeResult = local
        .clone()
        .applyAxisAngle(new Vector3(0, 1, 0), rotationY);
      const core = rotateY(37, 12, fixture.rotationY);
      expect(threeResult.x).toBeCloseTo(core.x, 6);
      expect(threeResult.z).toBeCloseTo(core.z, 6);
    }
  });
});
