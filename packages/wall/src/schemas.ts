import { z } from "zod";
import { canFinish } from "./finish.ts";
import {
  allowsColumns,
  allowsDisplay,
  isHanging,
  quantityRange,
  raiseHangingQuantity,
  rowsFor,
} from "./fixture-kinds.ts";
import { ProposalSchema } from "./proposal.ts";
import { withoutUnknownWare } from "./stored-ware.ts";
import { RenderCheckSchema } from "./render-check.ts";
import { SignSchema, VersionSignSchema } from "./sign.ts";
import {
  CollectionIdSchema,
  DepthSchema,
  DisplaySchema,
  FinishSchema,
  FixtureTypeSchema,
  OriginSchema,
  ProductCategorySchema,
} from "./vocab.ts";

export const MIN_KELVIN = 2700;
export const MAX_KELVIN = 6500;
export const MIN_INTENSITY = 20;
export const MAX_INTENSITY = 100;
export const GEOMETRY_TOLERANCE = 1e-9;

/** The most characters a product's `fabricLook` may have; the render request carries it too. */
export const MAX_FABRIC_LOOK_CHARS = 160;

const unit = z.number().min(0).max(1);
const text = z.string().min(1);

/** A product's name, colour and fabric in English; the German ones stay `name`, `colorName` and `fabric`. */
export const ProductTextSchema = z.object({
  name: text,
  colorName: text,
  fabric: z.string().optional(),
});
export type ProductText = z.infer<typeof ProductTextSchema>;

export const ProductSchema = z.object({
  id: text,
  name: text,
  category: ProductCategorySchema,
  colorName: text,
  imageUrl: text,
  /** The product's colour in the sketch, as `#rrggbb`. */
  swatch: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  /** What the label calls the material, in German, for people: "Kaschmir". */
  fabric: z.string().optional(),
  /** How the fabric looks, in English; sent with the render request, not used in its prompt. */
  fabricLook: z.string().min(1).max(MAX_FABRIC_LOOK_CHARS).optional(),
  /** The same three in English, for the page in English; only a test literal may go without. */
  en: ProductTextSchema.optional(),
});
export type Product = z.infer<typeof ProductSchema>;

/**
 * A placement as the live project and a proposal read it: a hanging piece stored as 1 (before a
 * section held several) is read as 3. `stored` is a placement of a render version's snapshot: it
 * keeps its quantity as it was, a hanging piece of 1 included, because its render showed that.
 */
const placementSchemaOf = (stored: boolean) =>
  z
    .object({
      productId: text,
      display: DisplaySchema,
      quantity: z.number().int(),
    })
    .transform((p) => ({
      ...p,
      quantity: stored
        ? p.quantity
        : raiseHangingQuantity(p.display, p.quantity),
    }))
    .refine((p) => {
      const { min, max } = quantityRange(p.display);
      return (
        p.quantity >= (stored && isHanging(p.display) ? 1 : min) &&
        p.quantity <= max
      );
    }, "a folded stack holds 2 to 6 pieces, a hanging piece 2 to 6, every other display exactly 1");
export const PlacementSchema = placementSchemaOf(false);
export type Placement = z.infer<typeof PlacementSchema>;

/** A mannequin of the older two-slot kind (rows 2) gets a third, empty slot, the head. */
const withHeadSlot = (input: unknown): unknown => {
  if (
    typeof input !== "object" ||
    input === null ||
    !("type" in input) ||
    input.type !== "mannequin" ||
    !("rows" in input) ||
    input.rows !== 2 ||
    !("slots" in input) ||
    !Array.isArray(input.slots) ||
    input.slots.length !== 2
  ) {
    return input;
  }
  return { ...input, rows: 3, slots: [...(input.slots as unknown[]), null] };
};

const fixtureShapeSchemaOf = (
  placement: ReturnType<typeof placementSchemaOf>,
) =>
  z
    .object({
      id: text,
      type: FixtureTypeSchema,
      origin: OriginSchema,
      x: z.number(),
      width: z.number(),
      depth: DepthSchema,
      columns: z.number().int(),
      rows: z.number().int(),
      slots: z.array(placement.nullable()),
      /**
       * The fixture's sketch box, vertically, as fractions of the region's height: both or neither.
       * Without them the box is today's, by type (`boxOf`).
       */
      y: unit.optional(),
      height: unit.optional(),
      /** The finish of an added rail, table or shelf (`canFinish`); without it the look of today. */
      finish: FinishSchema.optional(),
    })
    .superRefine((f, ctx) => {
      const issue = (message: string): void => {
        ctx.addIssue({ code: "custom", message });
      };
      if (!allowsColumns(f.type, f.columns)) {
        issue(`${String(f.columns)} columns are not allowed for ${f.type}`);
      }
      if (f.rows !== rowsFor(f.type)) {
        issue(`${f.type} has ${String(rowsFor(f.type))} rows`);
      }
      if (f.slots.length !== f.rows * f.columns) {
        issue("slots must hold rows * columns entries");
      }
      for (const slot of f.slots) {
        if (slot !== null && !allowsDisplay(f.type, slot.display)) {
          issue(`${slot.display} is not allowed for ${f.type}`);
        }
      }
      if (f.finish !== undefined && !canFinish(f)) {
        issue(`a ${f.origin} ${f.type} cannot carry a finish`);
      }
      if (f.x < 0) {
        issue("x must not be negative");
      }
      if (f.width <= 0 || f.width > 1) {
        issue("width must be above 0 and at most 1");
      }
      if (f.x + f.width > 1 + GEOMETRY_TOLERANCE) {
        issue("a fixture must lie inside the region");
      }
      if ((f.y === undefined) !== (f.height === undefined)) {
        issue("y and height come together or not at all");
      } else if (f.y !== undefined && f.height !== undefined) {
        if (f.height <= 0) {
          issue("height must be above 0");
        }
        if (f.y + f.height > 1 + GEOMETRY_TOLERANCE) {
          issue("a fixture's box must lie inside the region");
        }
      }
    });
/** Reads a mannequin with two slots as one with three (`withHeadSlot`), wherever a fixture parses. */
export const FixtureSchema = z.preprocess(
  withHeadSlot,
  fixtureShapeSchemaOf(placementSchemaOf(false)),
);
export type Fixture = z.infer<typeof FixtureSchema>;
/** A fixture of a render version's snapshot: its placements keep the quantities as stored. */
const StoredFixtureSchema = z.preprocess(
  withHeadSlot,
  fixtureShapeSchemaOf(placementSchemaOf(true)),
);

/** The fewest and the most points a frame's shape may have. */
export const MIN_SHAPE_POINTS = 3;
export const MAX_SHAPE_POINTS = 16;

/**
 * The shape of a frame: a closed polygon of 3 to 16 `[x, y]` points, in fractions of the photo
 * (the space of the region's `x` and `y`). The edges run between neighbours and from the last
 * point back to the first.
 */
export const ShapeSchema = z
  .array(z.tuple([unit, unit]))
  .min(MIN_SHAPE_POINTS)
  .max(MAX_SHAPE_POINTS);
export type Shape = z.infer<typeof ShapeSchema>;

/**
 * The least area a shape may enclose, in fractions of the photo's area: 0.01 %. The page's own
 * floor is far above it (a shape needs a box of 5 % per side and an area of 0.25 %), so this only
 * turns away a shape that has collapsed onto a line or a point.
 */
export const MIN_SHAPE_AREA = 0.0001;

/** The area the points enclose (shoelace formula), in the unit square's fractions. */
export const shapeArea = (
  points: readonly (readonly [number, number])[],
): number => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i] as readonly [number, number];
    const [x2, y2] = points[(i + 1) % points.length] as readonly [
      number,
      number,
    ];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
};

const shapeFitsBox = (
  shape: Shape,
  box: { x: number; y: number; width: number; height: number },
): boolean => {
  const xs = shape.map(([x]) => x);
  const ys = shape.map(([, y]) => y);
  const near = (a: number, b: number): boolean =>
    Math.abs(a - b) <= GEOMETRY_TOLERANCE;
  return (
    near(Math.min(...xs), box.x) &&
    near(Math.max(...xs), box.x + box.width) &&
    near(Math.min(...ys), box.y) &&
    near(Math.max(...ys), box.y + box.height)
  );
};

/**
 * The frame on the photo, in fractions of the photo. `x`, `y`, `width` and `height` are always
 * the bounding box. Without `shape` the frame is that rectangle; with it, the frame is the
 * polygon and the box is only the coordinate frame of everything else.
 */
export const RegionSchema = z
  .object({
    x: unit,
    y: unit,
    width: unit,
    height: unit,
    shape: ShapeSchema.optional(),
  })
  .refine(
    (r) => r.width > 0 && r.height > 0,
    "width and height must be above 0",
  )
  .refine(
    (r) =>
      r.x + r.width <= 1 + Number.EPSILON &&
      r.y + r.height <= 1 + Number.EPSILON,
    "region must lie inside the photo",
  )
  .refine(
    (r) => r.shape === undefined || shapeFitsBox(r.shape, r),
    "the shape's bounding box must be the region's",
  )
  .refine(
    (r) => r.shape === undefined || shapeArea(r.shape) >= MIN_SHAPE_AREA,
    "the shape must enclose an area",
  );
export type Region = z.infer<typeof RegionSchema>;

export const LightSchema = z.object({
  kelvin: z.number().min(MIN_KELVIN).max(MAX_KELVIN),
  intensity: z.number().min(MIN_INTENSITY).max(MAX_INTENSITY),
});
export type Light = z.infer<typeof LightSchema>;

/** The most rings and the most points per ring an outline may have. */
export const MAX_OUTLINE_RINGS = 8;
export const MIN_RING_POINTS = 3;
export const MAX_RING_POINTS = 200;

/**
 * The outline of a detected object: 1 to 8 rings of 3 to 200 `[x, y]` points, in fractions of
 * the frame (the space of `x`, `width`, `y` and `height`). The rings of a shape's holes (and
 * the islands inside them) are rings of their own, in any orientation. Only the overlay of step 1 reads it.
 */
export const OutlineSchema = z
  .array(
    z
      .array(z.tuple([unit, unit]))
      .min(MIN_RING_POINTS)
      .max(MAX_RING_POINTS),
  )
  .min(1)
  .max(MAX_OUTLINE_RINGS);
export type Outline = z.infer<typeof OutlineSchema>;

export const DetectedFixtureSchema = z.object({
  id: text,
  type: FixtureTypeSchema,
  x: unit,
  width: unit.refine((w) => w > 0, "width must be above 0"),
  /** Optional vertical extent of the box in the photo; only the overlay of step 1 reads it. */
  y: unit.optional(),
  height: unit.optional(),
  /** An invalid outline is dropped, the entry (and the stored project with it) stays. */
  outline: OutlineSchema.optional().catch(undefined),
  /** Measured at detection; the start value of the fixture's depth. An invalid one is dropped. */
  depth: DepthSchema.optional().catch(undefined),
  /** Reported by the detection: the box shows no merchandise. An invalid value is dropped. */
  empty: z.boolean().optional().catch(undefined),
  keep: z.boolean(),
});
export type DetectedFixture = z.infer<typeof DetectedFixtureSchema>;

export const RenderVersionSchema = z.object({
  id: text,
  createdAt: text,
  /** A key of the image store; the blob is the full photo with the rendered region. */
  imageUrl: text,
  /** The render route answers a bare PNG: there is no id to keep, unless a later one adds it. */
  requestId: text.optional(),
  /** A key of the image store: the promo clip of this version, if one was made. */
  videoUrl: text.optional(),
  /** The check of the render against the plan; a broken one is dropped, the version stays. */
  check: RenderCheckSchema.optional().catch(undefined),
  /** The version was rendered with the corrections of an earlier check. */
  corrected: z.boolean().optional(),
  snapshot: z.object({
    fixtures: z.array(StoredFixtureSchema),
    light: LightSchema,
    sign: VersionSignSchema.optional().catch(undefined),
    /**
     * The brand the render was made for. Absent on a version stored before it was kept; read it
     * through `versionCollectionOf`.
     */
    collectionId: CollectionIdSchema.optional().catch(undefined),
  }),
  /** The image before a wordmark was set in. */
  plainUrl: text.optional(),
});
export type RenderVersion = z.infer<typeof RenderVersionSchema>;

const hasUniqueIds = (items: readonly { readonly id: string }[]): boolean =>
  new Set(items.map((item) => item.id)).size === items.length;

export const ProjectSchema = z
  .object({
    id: text,
    photoUrl: z.string().nullable(),
    region: RegionSchema.nullable(),
    regionWidthMeters: z.number().positive().optional(),
    detected: z.array(DetectedFixtureSchema),
    clearedPhotoUrl: z.string().nullable(),
    /** Step 1: also remove what is not on the list, not only the merchandise. Off by default. */
    removeUnlisted: z.boolean().default(false),
    fixtures: z.array(FixtureSchema),
    light: LightSchema,
    versions: z.array(RenderVersionSchema),
    /** The AI's last stocking with its reasons; a broken one is dropped, the project stays. */
    proposal: ProposalSchema.optional().catch(undefined),
    /**
     * The fixtures a loaded sample starts with that are not in its photo (the added mannequins);
     * «Aufbau zurücksetzen» brings them back. Absent on every project that is not a sample.
     */
    sampleAdded: z.array(FixtureSchema).optional(),
    /** The wall's collection; without one (or with an unknown one) it is BOSS (`collectionOf`). */
    collectionId: CollectionIdSchema.optional().catch(undefined),
    sign: SignSchema.optional().catch(undefined),
  })
  .refine((p) => hasUniqueIds(p.fixtures), "fixture ids must be unique")
  .refine((p) => hasUniqueIds(p.detected), "detected ids must be unique")
  // A product of a brand that left the catalogue is emptied from its slot, not an error.
  .transform(withoutUnknownWare);
export type Project = z.infer<typeof ProjectSchema>;
