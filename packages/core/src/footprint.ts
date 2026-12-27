import { rotateY } from "./geometry.ts";
import type { Fixture } from "./schemas/format.ts";

/** Depth of a clothes rail with hangers, front to back. */
export const RAIL_DEPTH_CM = 50;
/** Depth of a wall shelf. */
export const WALL_SHELF_DEPTH_CM = 35;
/** Side of the square footprint of a mannequin. */
export const MANNEQUIN_SIDE_CM = 50;

export type Rect = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

/** Width (local X) and depth (local Z) of a fixture's footprint, in cm. */
export function fixtureSize(fixture: Fixture): {
  widthCm: number;
  depthCm: number;
} {
  switch (fixture.type) {
    case "rail":
      return { widthCm: fixture.params.lengthCm, depthCm: RAIL_DEPTH_CM };
    case "wallShelf":
      return {
        widthCm: fixture.params.widthCm,
        depthCm: WALL_SHELF_DEPTH_CM,
      };
    case "table":
      return {
        widthCm: fixture.params.widthCm,
        depthCm: fixture.params.depthCm,
      };
    case "mannequin":
      return { widthCm: MANNEQUIN_SIDE_CM, depthCm: MANNEQUIN_SIDE_CM };
  }
}

/** Axis-aligned world rectangle covered by a fixture on the floor. */
export function fixtureFootprint(fixture: Fixture): Rect {
  const { widthCm, depthCm } = fixtureSize(fixture);
  const corners = [
    [-widthCm / 2, -depthCm / 2],
    [widthCm / 2, -depthCm / 2],
    [widthCm / 2, depthCm / 2],
    [-widthCm / 2, depthCm / 2],
  ].map(([x = 0, z = 0]) => rotateY(x, z, fixture.rotationY));
  const xs = corners.map((c) => fixture.position.x + c.x);
  const zs = corners.map((c) => fixture.position.z + c.z);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}
