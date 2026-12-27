import { normalizeGlb, type NormalizeResult } from "./normalize.ts";
import type { Category } from "./schemas/category.ts";
import {
  buildSyntheticGarment,
  type SyntheticGarmentOptions,
} from "./synthetic-garment.ts";

export type FixtureSpec = {
  id: string;
  category: Category;
  garment: SyntheticGarmentOptions;
};

const BASE: Pick<
  SyntheticGarmentOptions,
  "columns" | "rows" | "texturePx" | "offsetM" | "scale"
> = {
  columns: 120,
  rows: 160,
  texturePx: 1024,
  offsetM: [0.3, -0.2, 0.1],
  scale: 1.3,
};

/** Three differently shaped and coloured stand-ins; they match the garments listed in `scene/spike1.json`. */
export const FIXTURES: readonly FixtureSpec[] = [
  {
    id: "fixture-outerwear",
    category: "outerwear",
    garment: {
      ...BASE,
      color: [0.12, 0.13, 0.2],
      heightM: 0.9,
      halfWidthM: 0.28,
      flare: 0.25,
    },
  },
  {
    id: "fixture-knit",
    category: "knit",
    garment: {
      ...BASE,
      color: [0.62, 0.5, 0.33],
      heightM: 0.6,
      halfWidthM: 0.24,
      flare: 0.05,
    },
  },
  {
    id: "fixture-dress",
    category: "dress",
    garment: {
      ...BASE,
      color: [0.45, 0.14, 0.12],
      heightM: 1.1,
      halfWidthM: 0.18,
      flare: 1.1,
    },
  },
];

export async function buildFixture(
  spec: FixtureSpec,
): Promise<NormalizeResult> {
  return normalizeGlb(await buildSyntheticGarment(spec.garment), {
    id: spec.id,
    category: spec.category,
  });
}
