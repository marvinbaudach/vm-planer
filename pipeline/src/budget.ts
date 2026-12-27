import type { Category } from "./schemas/category.ts";
import { CATEGORY_LENGTH_CM } from "./schemas/category.ts";

export const MAX_TRIANGLES = 30_000;
export const MAX_TEXTURE_PX = 2048;
export const WEBP_MIME = "image/webp";
/** Bounding-box top and centre must sit within this distance of the hook point. */
export const ORIGIN_TOLERANCE_CM = 1;
/** Allowed relative deviation of the height from the category length. */
export const HEIGHT_TOLERANCE = 0.1;

export const FABRIC_ROUGHNESS = 0.9;
export const FABRIC_METALNESS = 0;
export const SHEEN_COLOR_SCALE = 0.5;
export const SHEEN_ROUGHNESS = 0.8;

export function categoryHeightM(category: Category): number {
  return CATEGORY_LENGTH_CM[category] / 100;
}
