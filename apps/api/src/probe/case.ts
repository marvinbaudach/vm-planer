import path from "node:path";
import {
  DepthSchema,
  DisplaySchema,
  FixtureTypeSchema,
  LightSchema,
  MAX_STACK,
  OriginSchema,
  RegionSchema,
} from "@vm-planner/wall";
import { z } from "zod";

const MAX_PRODUCTS = 6;
const MAX_NAME_CHARS = 80;
const MAX_KEPT_FIXTURE_CHARS = 200;
const MAX_LIST_ITEMS = 20;

/** Names and descriptions go into the prompt verbatim: no line breaks to start new instructions. */
const NO_LINE_BREAK = /^[^\r\n\u2028\u2029]*$/;
const NO_LINE_BREAK_OR_QUOTE = /^[^\r\n\u2028\u2029"]*$/;

/**
 * A file inside the case folder, written relative to it: no absolute path and
 * no `..` segment. Symlinks are checked when the file is opened.
 */
const caseFile = z
  .string()
  .min(1)
  .refine(
    (name) => !path.posix.isAbsolute(name) && !path.win32.isAbsolute(name),
    "must be relative to the case folder",
  )
  .refine(
    (name) => !name.split(/[\\/]/).includes(".."),
    'must not contain ".." segments',
  );

export const FixtureSpecSchema = z.object({
  number: z.number().int().min(1),
  type: FixtureTypeSchema,
  /** Left edge inside the region, in percent of the region width. */
  xPercent: z.number().min(0).max(100),
  widthPercent: z.number().gt(0).max(100),
  depth: DepthSchema,
  origin: OriginSchema,
});

export const PlacementSpecSchema = z.object({
  /** The `number` of a fixture. */
  fixture: z.number().int().min(1),
  /** Zero-based index into `products`. */
  productIndex: z.number().int().min(0),
  display: DisplaySchema,
  quantity: z.number().int().min(1).max(MAX_STACK),
});

export const ProductSpecSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(MAX_NAME_CHARS)
    .regex(
      NO_LINE_BREAK_OR_QUOTE,
      "must not contain line breaks or double quotes",
    ),
  /** Path relative to the case directory. */
  image: caseFile,
});

export const CaseSchema = z
  .object({
    /** Path relative to the case directory. */
    photo: caseFile,
    region: RegionSchema,
    regionWidthMeters: z.number().positive().optional(),
    /** Plain-language descriptions of the fixtures that stay, empty, when clearing. */
    keptFixtures: z
      .array(
        z
          .string()
          .min(1)
          .max(MAX_KEPT_FIXTURE_CHARS)
          .regex(NO_LINE_BREAK, "must not contain line breaks"),
      )
      .max(MAX_LIST_ITEMS),
    /** Transparent PNG drawn over the region (without margin), relative to the case directory. */
    sketch: caseFile,
    fixtures: z.array(FixtureSpecSchema).max(MAX_LIST_ITEMS),
    placements: z.array(PlacementSpecSchema).max(MAX_LIST_ITEMS),
    products: z.array(ProductSpecSchema).max(MAX_PRODUCTS),
    light: LightSchema,
  })
  .superRefine((spec, ctx) => {
    const numbers = new Set(spec.fixtures.map((f) => f.number));
    if (numbers.size !== spec.fixtures.length) {
      ctx.addIssue({
        code: "custom",
        message: "fixture numbers must be unique",
        path: ["fixtures"],
      });
    }
    spec.placements.forEach((placement, index) => {
      if (!numbers.has(placement.fixture)) {
        ctx.addIssue({
          code: "custom",
          message: `no fixture numbered ${String(placement.fixture)}`,
          path: ["placements", index, "fixture"],
        });
      }
      if (placement.productIndex >= spec.products.length) {
        ctx.addIssue({
          code: "custom",
          message: `no product at index ${String(placement.productIndex)}`,
          path: ["placements", index, "productIndex"],
        });
      }
    });
  });

export type CaseSpec = z.infer<typeof CaseSchema>;
export type FixtureSpec = z.infer<typeof FixtureSpecSchema>;
export type PlacementSpec = z.infer<typeof PlacementSpecSchema>;
