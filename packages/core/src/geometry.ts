import type { Band } from "./vocab.ts";

/** A hanging item's visual centre sits this far below the bar. */
export const HANGING_DROP_CM = 45;
/** A folded stack's visual centre sits this far above its surface. */
export const FOLDED_LIFT_CM = 10;
/** A dressed mannequin's visual centre. */
export const MANNEQUIN_REFERENCE_HEIGHT_CM = 140;

export const BAND_EYE_MIN_CM = 130;
export const BAND_EYE_MAX_CM = 170;
export const BAND_REACH_MIN_CM = 70;

export function hangingReferenceHeight(barHeightCm: number): number {
  return barHeightCm - HANGING_DROP_CM;
}

export function shelfReferenceHeight(levelHeightCm: number): number {
  return levelHeightCm + FOLDED_LIFT_CM;
}

export function tableReferenceHeight(heightCm: number): number {
  return heightCm + FOLDED_LIFT_CM;
}

/** Height band of a reference height; the four bands partition the real line. */
export function bandOf(referenceHeightCm: number): Band {
  if (referenceHeightCm > BAND_EYE_MAX_CM) return "high";
  if (referenceHeightCm >= BAND_EYE_MIN_CM) return "eye";
  if (referenceHeightCm >= BAND_REACH_MIN_CM) return "reach";
  return "low";
}

/** Rounds to 0.01 cm and normalises -0, so derived positions are stable data. */
export function roundCm(value: number): number {
  return Math.round(value * 100) / 100 + 0;
}

const EXACT_TRIG: Readonly<Record<number, readonly [number, number]>> = {
  0: [0, 1],
  90: [1, 0],
  180: [0, -1],
  270: [-1, 0],
};

function sinCos(degrees: number): readonly [number, number] {
  const normalised = ((degrees % 360) + 360) % 360;
  const exact = EXACT_TRIG[normalised];
  if (exact) return exact;
  const radians = (degrees * Math.PI) / 180;
  return [Math.sin(radians), Math.cos(radians)];
}

/**
 * Rotates a local (x, z) offset about +Y with the three.js convention:
 * x' = x cos(t) + z sin(t), z' = -x sin(t) + z cos(t).
 */
export function rotateY(
  x: number,
  z: number,
  degrees: number,
): { x: number; z: number } {
  const [sin, cos] = sinCos(degrees);
  // `+ 0` turns -0 into 0, so exact rotations compare equal.
  return { x: x * cos + z * sin + 0, z: -x * sin + z * cos + 0 };
}
