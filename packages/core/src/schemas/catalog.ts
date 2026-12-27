import { z } from "zod";
import {
  CategorySchema,
  PresentationSchema,
  TagSchema,
  TemplateIdSchema,
} from "../vocab.ts";

export const ColorSchema = z.object({
  hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  /** CIELAB L*, rounded to 0.1. */
  lightness: z.number().min(0).max(100),
});

export const HangingAssetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("model"),
    url: z.string().min(1),
    templateId: TemplateIdSchema.optional(),
  }),
  z.object({ kind: z.literal("template"), templateId: TemplateIdSchema }),
]);

export const FoldedAssetSchema = z.object({
  templateId: TemplateIdSchema,
  textureUrl: z.string().min(1).optional(),
});

export const ProductSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    category: CategorySchema,
    color: ColorSchema,
    tags: z.array(TagSchema),
    /** Preference order: the first entry is the preferred presentation. */
    presentations: z.array(PresentationSchema).min(1),
    assets: z.object({
      hanging: HangingAssetSchema.optional(),
      folded: FoldedAssetSchema.optional(),
      thumbnailUrl: z.string().min(1),
    }),
  })
  .superRefine((product, ctx) => {
    product.presentations.forEach((presentation, i) => {
      if (!product.assets[presentation]) {
        ctx.addIssue({
          code: "custom",
          path: ["presentations", i],
          message: `Presentation "${presentation}" has no ${presentation} asset.`,
        });
      }
      if (product.presentations.indexOf(presentation) !== i) {
        ctx.addIssue({
          code: "custom",
          path: ["presentations", i],
          message: `Presentation "${presentation}" is listed twice.`,
        });
      }
    });
    product.tags.forEach((tag, i) => {
      if (product.tags.indexOf(tag) !== i) {
        ctx.addIssue({
          code: "custom",
          path: ["tags", i],
          message: `Tag "${tag}" is listed twice.`,
        });
      }
    });
  });

/** A mannequin plus outfit as a single model. */
export const LookSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  productIds: z.array(z.string().min(1)).min(1),
  modelUrl: z.string().min(1),
});

export const CatalogSchema = z.object({
  version: z.string().min(1),
  products: z.array(ProductSchema),
  looks: z.array(LookSchema),
});

export type Product = z.infer<typeof ProductSchema>;
export type Look = z.infer<typeof LookSchema>;
export type Catalog = z.infer<typeof CatalogSchema>;
