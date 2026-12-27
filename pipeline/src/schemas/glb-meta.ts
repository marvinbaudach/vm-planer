import { z } from "zod";
import { CategorySchema } from "./category.ts";

/** Stored in the GLB's root extras by `normalize`; read back by `check` and `models:index`. */
export const GlbMetaSchema = z.object({
  id: z.string().min(1),
  category: CategorySchema,
});

export type GlbMeta = z.infer<typeof GlbMetaSchema>;

export const GLB_META_KEY = "vmPlanner";
