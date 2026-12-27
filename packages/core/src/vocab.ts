import { z } from "zod";

/** Zones shared by every store format; rules reference zones, never fixtures. */
export const ZONES = [
  "window",
  "entrance",
  "wall-left",
  "wall-back",
  "wall-right",
  "center",
] as const;
export const ZoneSchema = z.enum(ZONES);
export type Zone = z.infer<typeof ZoneSchema>;

export const BANDS = ["high", "eye", "reach", "low"] as const;
export const BandSchema = z.enum(BANDS);
export type Band = z.infer<typeof BandSchema>;

/** Canonical category order, also the tail order for `groupByCategory`. */
export const CATEGORIES = [
  "outerwear",
  "knit",
  "top",
  "trousers",
  "dress",
] as const;
export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

export const TAGS = ["hero", "core", "new"] as const;
export const TagSchema = z.enum(TAGS);
export type Tag = z.infer<typeof TagSchema>;

export const PRESENTATIONS = ["hanging", "folded"] as const;
export const PresentationSchema = z.enum(PRESENTATIONS);
export type Presentation = z.infer<typeof PresentationSchema>;

export const SLOT_KINDS = ["hanging", "folded", "mannequin"] as const;
export const SlotKindSchema = z.enum(SLOT_KINDS);
export type SlotKind = z.infer<typeof SlotKindSchema>;

export const WALLS = ["front", "back", "left", "right"] as const;
export const WallSchema = z.enum(WALLS);
export type Wall = z.infer<typeof WallSchema>;

export const TEMPLATE_IDS = [
  "hanging-top",
  "hanging-jacket",
  "hanging-trousers",
  "hanging-dress",
  "folded-stack",
] as const;
export const TemplateIdSchema = z.enum(TEMPLATE_IDS);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export const STORE_FORMAT_IDS = ["flagship", "store", "shop-in-shop"] as const;
export type StoreFormatId = (typeof STORE_FORMAT_IDS)[number];

export const Vec3Schema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});
export type Vec3 = z.infer<typeof Vec3Schema>;

/** Rule ids that the solver or the UI own; rule sets must not use them. */
export const RESERVED_RULE_IDS = ["default-fill", "manual"] as const;
