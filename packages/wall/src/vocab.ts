import { z } from "zod";

export const FixtureTypeSchema = z.enum([
  "rail",
  "mannequin",
  "table",
  "shelf",
  "cabinet",
]);
export type FixtureType = z.infer<typeof FixtureTypeSchema>;

export const DepthSchema = z.enum(["wall", "front"]);
export type Depth = z.infer<typeof DepthSchema>;

export const DisplaySchema = z.enum([
  "hanging_front",
  "hanging_side",
  "folded_single",
  "folded_stack",
  "flat",
  "worn",
  "standing",
]);
export type Display = z.infer<typeof DisplaySchema>;

export const ProductCategorySchema = z.enum([
  "coat",
  "dress",
  "knit",
  "trousers",
  "blouse",
  "blazer",
  "skirt",
  "top",
  "shirt",
  "jacket",
  "hat",
  "bag",
  "shoes",
  "belt",
]);
export type ProductCategory = z.infer<typeof ProductCategorySchema>;

/** The collections a wall can show, one brand each (see `COLLECTIONS`). */
export const CollectionIdSchema = z.enum([
  "boss",
  "maxmara",
  "ralphlauren",
  "akris",
]);
export type CollectionId = z.infer<typeof CollectionIdSchema>;

export const OriginSchema = z.enum(["detected", "added"]);
export type Origin = z.infer<typeof OriginSchema>;

/** The finish an added rail, table or shelf is made in; see `canFinish`. */
export const FinishSchema = z.enum([
  "black",
  "white",
  "oak",
  "brass",
  "chrome",
]);
export type Finish = z.infer<typeof FinishSchema>;
