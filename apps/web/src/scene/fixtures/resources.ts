import {
  BoxGeometry,
  CylinderGeometry,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
} from "three";
import { cmToM } from "../units.ts";
import type { PartMaterialId, PartShape } from "./parts.ts";

const CYLINDER_SEGMENTS = 20;
const SPHERE_SEGMENTS = 24;
const SPHERE_RINGS = 16;

/**
 * Shared by every instance of the same shape, so a format switch neither
 * rebuilds nor leaks them. Meshes that use them carry `dispose={null}`.
 */
const geometries = new Map<string, BufferGeometry>();

function build(shape: PartShape): BufferGeometry {
  switch (shape.kind) {
    case "box": {
      const [x, y, z] = shape.sizeCm;
      return new BoxGeometry(cmToM(x), cmToM(y), cmToM(z));
    }
    case "cylinder":
      return new CylinderGeometry(
        cmToM(shape.radiusTopCm),
        cmToM(shape.radiusBottomCm),
        cmToM(shape.heightCm),
        CYLINDER_SEGMENTS,
      );
    case "sphere":
      return new SphereGeometry(
        cmToM(shape.radiusCm),
        SPHERE_SEGMENTS,
        SPHERE_RINGS,
      );
  }
}

export function partGeometry(shape: PartShape): BufferGeometry {
  const key = JSON.stringify(shape);
  const cached = geometries.get(key);
  if (cached) return cached;
  const created = build(shape);
  geometries.set(key, created);
  return created;
}

export const PART_MATERIALS: Readonly<
  Record<PartMaterialId, MeshStandardMaterial>
> = {
  metal: new MeshStandardMaterial({
    color: "#1b1b1d",
    metalness: 0.5,
    roughness: 0.45,
  }),
  board: new MeshStandardMaterial({ color: "#2a2a2c", roughness: 0.6 }),
  white: new MeshStandardMaterial({ color: "#f3f1ed", roughness: 0.85 }),
  island: new MeshStandardMaterial({ color: "#f4f2ee", roughness: 0.5 }),
  // A large soft surface: bright enough to read as lit from within, not to blow out.
  glow: new MeshStandardMaterial({
    color: "#f6f3ee",
    emissive: "#fff1de",
    emissiveIntensity: 1,
    roughness: 1,
  }),
  // Small and brighter than the glow it outlines.
  line: new MeshStandardMaterial({
    color: "#ffffff",
    emissive: "#fff8ee",
    emissiveIntensity: 2.5,
    roughness: 1,
  }),
  mannequin: new MeshStandardMaterial({ color: "#ebe8e1", roughness: 0.55 }),
};
