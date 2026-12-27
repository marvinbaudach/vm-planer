import { z } from "zod";

/** Same vocabulary as core's `CATEGORIES`; compared after the merge. */
export const CategorySchema = z.enum([
  "outerwear",
  "knit",
  "top",
  "trousers",
  "dress",
]);

export type Category = z.infer<typeof CategorySchema>;

/** Real-world garment height per category, measured from hook point to hem. */
export const CATEGORY_LENGTH_CM = {
  outerwear: 100,
  knit: 68,
  top: 72,
  trousers: 105,
  dress: 115,
} as const satisfies Record<Category, number>;
