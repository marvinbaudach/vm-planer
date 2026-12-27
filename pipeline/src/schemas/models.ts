import { z } from "zod";
import { CategorySchema } from "./category.ts";

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

/** Written by `check --json`, read by the preview page. */
export const FileReportSchema = z.object({
  file: z.string(),
  category: CategorySchema.nullable(),
  triangles: z.number().int(),
  textures: z.array(
    z.object({
      name: z.string(),
      width: z.number().int(),
      height: z.number().int(),
      mimeType: z.string(),
    }),
  ),
  bboxCm: z.object({
    min: Vec3Schema,
    max: Vec3Schema,
    size: Vec3Schema,
    center: Vec3Schema,
  }),
  bytes: z.number().int(),
  violations: z.array(z.string()),
});

export const CheckReportSchema = z.object({
  ok: z.boolean(),
  totalBytes: z.number().int(),
  files: z.array(FileReportSchema),
});

/** Written by `models:index`, read by the preview page. */
export const ModelsIndexSchema = z.object({
  models: z.array(
    z.object({
      id: z.string(),
      category: CategorySchema.nullable(),
      /** Relative to the viewer's public root. */
      url: z.string(),
      bytes: z.number().int(),
    }),
  ),
});

export type FileReport = z.infer<typeof FileReportSchema>;
export type CheckReport = z.infer<typeof CheckReportSchema>;
export type ModelsIndex = z.infer<typeof ModelsIndexSchema>;
