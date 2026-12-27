/** A primitive of a procedural fixture, in the fixture's local frame (cm, floor origin, +Z front). */

export type PartShape =
  | { kind: "box"; sizeCm: readonly [number, number, number] }
  | {
      kind: "cylinder";
      radiusTopCm: number;
      radiusBottomCm: number;
      heightCm: number;
    }
  | { kind: "sphere"; radiusCm: number };

/**
 * `metal` is black powder-coated steel, `board` a dark shelf board, `white` matte
 * white, `island` the solid white of an island, `glow` the large soft emissive
 * back of a niche, `line` a thin bright light line, `mannequin` matte off-white.
 */
export type PartMaterialId =
  "metal" | "board" | "white" | "island" | "glow" | "line" | "mannequin";

export type FixturePart = {
  shape: PartShape;
  material: PartMaterialId;
  positionCm: readonly [number, number, number];
  /** Euler angles in radians. */
  rotation?: readonly [number, number, number];
  scale?: readonly [number, number, number];
};
