import type { Category } from "@vm-planner/core";
import {
  MANNEQUIN_HIP_HEIGHT_CM,
  MANNEQUIN_SHOULDER_HEIGHT_CM,
} from "../fixtures/dimensions.ts";
import { cmToM, type Tuple3 } from "../units.ts";
import { SHOULDER_DROP_M } from "./templates.ts";

/**
 * How a template garment sits on the procedural mannequin: the template's
 * shoulder line (or waistband) goes to `anchorHeightCm`, scaled so it wraps
 * the figure. Templates are flat, so `z` stretches them to cover the torso.
 */
type Dressing = {
  anchorHeightCm: number;
  scale: Tuple3;
};

const WAIST_HEIGHT_CM = MANNEQUIN_HIP_HEIGHT_CM + 8;

const DRESSING: Readonly<Record<Category, Dressing>> = {
  outerwear: {
    anchorHeightCm: MANNEQUIN_SHOULDER_HEIGHT_CM,
    scale: [1, 1, 5.2],
  },
  knit: {
    anchorHeightCm: MANNEQUIN_SHOULDER_HEIGHT_CM,
    scale: [0.95, 0.95, 4.4],
  },
  top: {
    anchorHeightCm: MANNEQUIN_SHOULDER_HEIGHT_CM,
    scale: [0.95, 0.95, 4.4],
  },
  dress: { anchorHeightCm: MANNEQUIN_SHOULDER_HEIGHT_CM, scale: [0.9, 1, 4.4] },
  trousers: { anchorHeightCm: WAIST_HEIGHT_CM, scale: [1, 1, 2.9] },
};

/** Inner layers first, so outerwear is drawn over knits and tops. */
const LAYER_ORDER: readonly Category[] = [
  "dress",
  "trousers",
  "top",
  "knit",
  "outerwear",
];

export function layerIndex(category: Category): number {
  return LAYER_ORDER.indexOf(category);
}

/** Position (in the mannequin's frame, metres) and scale of a garment of `category`. */
export function dressingFor(category: Category): {
  position: Tuple3;
  scale: Tuple3;
} {
  const { anchorHeightCm, scale } = DRESSING[category];
  return {
    position: [0, cmToM(anchorHeightCm) + SHOULDER_DROP_M * scale[1], 0],
    scale,
  };
}
