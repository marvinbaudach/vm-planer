import type { Fixture, Vec3 } from "@vm-planner/core";

/** World unit of the scene is the metre; core geometry is in cm. */
export const CM_TO_M = 0.01;

export type Tuple3 = readonly [number, number, number];

export function cmToM(cm: number): number {
  return cm * CM_TO_M;
}

export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** A core position in cm as a scene position in metres; same axes, Y up. */
export function vec3ToMeters(v: Vec3): Tuple3 {
  return [cmToM(v.x), cmToM(v.y), cmToM(v.z)];
}

export type Transform = {
  /** Metres. */
  position: Tuple3;
  /** Radians about +Y, the same convention as core's `rotationY` degrees. */
  rotationY: number;
};

/** Where a fixture's local frame (floor origin, +Z front) sits in the scene. */
export function fixtureTransform(fixture: Fixture): Transform {
  return {
    position: vec3ToMeters(fixture.position),
    rotationY: degToRad(fixture.rotationY),
  };
}
