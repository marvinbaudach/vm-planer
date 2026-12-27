import type {
  MannequinFixture,
  RailFixture,
  Room,
  TableFixture,
  WallShelfFixture,
} from "../schemas/format.ts";
import type { Zone } from "../vocab.ts";

/** Gap between a wall fixture's back edge and the wall. */
export const WALL_GAP_CM = 5;

type Placement = {
  id: string;
  zone: Zone;
  x: number;
  z: number;
  rotationY: number;
};

/** World z of the centre of a fixture of `depthCm` standing against the back wall. */
export function backWallZ(room: Room, depthCm: number): number {
  return -room.depthCm / 2 + WALL_GAP_CM + depthCm / 2;
}

/** World x of the centre of a fixture of `depthCm` standing against the left wall. */
export function leftWallX(room: Room, depthCm: number): number {
  return -room.widthCm / 2 + WALL_GAP_CM + depthCm / 2;
}

/** World x of the centre of a fixture of `depthCm` standing against the right wall. */
export function rightWallX(room: Room, depthCm: number): number {
  return room.widthCm / 2 - WALL_GAP_CM - depthCm / 2;
}

export function rail(
  at: Placement,
  params: { lengthCm: number; barHeightCm: number; spacingCm: number },
): RailFixture {
  return {
    id: at.id,
    type: "rail",
    zone: at.zone,
    position: { x: at.x, y: 0, z: at.z },
    rotationY: at.rotationY,
    params,
  };
}

export function wallShelf(
  at: Placement,
  params: { widthCm: number; levelHeightsCm: number[]; slotsPerLevel: number },
): WallShelfFixture {
  return {
    id: at.id,
    type: "wallShelf",
    zone: at.zone,
    position: { x: at.x, y: 0, z: at.z },
    rotationY: at.rotationY,
    params,
  };
}

export function table(
  at: Placement,
  params: { widthCm: number; depthCm: number; heightCm: number; slots: number },
): TableFixture {
  return {
    id: at.id,
    type: "table",
    zone: at.zone,
    position: { x: at.x, y: 0, z: at.z },
    rotationY: at.rotationY,
    params,
  };
}

export function mannequin(at: Placement): MannequinFixture {
  return {
    id: at.id,
    type: "mannequin",
    zone: at.zone,
    position: { x: at.x, y: 0, z: at.z },
    rotationY: at.rotationY,
    params: {},
  };
}
