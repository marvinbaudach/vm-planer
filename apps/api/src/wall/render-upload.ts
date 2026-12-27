import {
  ArrangementSchema,
  CollectionIdSchema,
  LangSchema,
  LightSchema,
  MAX_FABRIC_LOOK_CHARS,
  RegionSchema,
} from "@vm-planner/wall";
import type { Context } from "hono";
import sharp from "sharp";
import { z } from "zod";
import {
  MAX_COLOR_NAME_CHARS,
  MAX_CORRECTIONS,
  MAX_CORRECTION_CHARS,
  MAX_NOTE_CHARS,
  MAX_REF_BYTES,
  MAX_REF_NAME_CHARS,
  MAX_REFS,
  MAX_SKETCH_BYTES,
  MAX_UPLOAD_PIXELS,
} from "./config.ts";
import { WallError } from "./errors.ts";

/** The `spec` part of `POST /api/wall/render`. */
export const RenderSpecSchema = z.object({
  region: RegionSchema,
  light: LightSchema,
  /** One product name per `ref` part, in order. */
  refs: z.array(z.string().min(1).max(MAX_REF_NAME_CHARS)).max(MAX_REFS),
  /**
   * How each product's fabric looks and what its colour is called, by product name; an older
   * page sends none. The look is accepted and validated, not written into the prompt since the
   * paid check of 29 Nov 2026; the colour name goes into the line of the product's photo.
   */
  products: z
    .array(
      z.object({
        name: z.string().min(1).max(MAX_REF_NAME_CHARS),
        look: z.string().min(1).max(MAX_FABRIC_LOOK_CHARS).optional(),
        colorName: z
          .string()
          .trim()
          .min(1)
          .max(MAX_COLOR_NAME_CHARS)
          .optional(),
      }),
    )
    .max(MAX_REFS)
    .optional(),
  note: z.string().max(MAX_NOTE_CHARS).optional(),
  /** Every fixture of the area, with pieces or without, left to right, for the prompt; an older page sends none. */
  arrangement: ArrangementSchema.optional(),
  /** What an earlier render of this arrangement did wrong, from its check. */
  corrections: z
    .array(z.string().min(1).max(MAX_CORRECTION_CHARS))
    .max(MAX_CORRECTIONS)
    .optional(),
  /**
   * The wall's collection, by id; the api looks the brand's standards up and adds them to the render
   * prompt and the check. Absent (an older page): the plain wording. An unknown id is a 400.
   */
  collection: CollectionIdSchema.optional(),
  /**
   * The language of the check's `text`; absent means
   * German. The render ignores it.
   */
  lang: LangSchema.optional(),
  /** A setup render: furniture only, no garments. */
  setup: z.literal(true).optional(),
});

export type RenderSpec = z.infer<typeof RenderSpecSchema>;

/** A product photo as the upload helper takes it: the bytes and the type sharp found in them. */
export type RefImage = {
  readonly bytes: Uint8Array;
  readonly contentType: string;
};

export type RenderForm = {
  readonly sketch: Uint8Array;
  readonly refs: readonly RefImage[];
  readonly spec: RenderSpec;
};

const REF_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const invalid = (message: string): WallError =>
  new WallError("invalid_input", message);

/**
 * The parts of the body with repeated names kept: a name that occurs twice
 * is an array (`ref` is the only part that may), once it is the value itself.
 */
export async function readRenderForm(
  c: Context,
): Promise<Record<string, unknown>> {
  try {
    return await c.req.parseBody({ all: true });
  } catch (cause) {
    throw new WallError(
      "invalid_input",
      "The body must be multipart form data.",
      { cause },
    );
  }
}

function filePart(
  form: Record<string, unknown>,
  name: string,
  maxBytes: number,
): File {
  const part = form[name];
  if (!(part instanceof File)) throw invalid(`The ${name} part is missing.`);
  if (part.size > maxBytes) {
    throw new WallError("photo_too_large", `The ${name} part is too large.`);
  }
  return part;
}

async function formatOf(
  bytes: Uint8Array,
  name: string,
): Promise<{ format: string; pixels: number }> {
  try {
    const image = sharp(bytes, { limitInputPixels: MAX_UPLOAD_PIXELS });
    const meta = await image.metadata();
    const pixels = meta.width * meta.height;
    // Check the size the header claims before decoding anything.
    if (!(pixels > 0) || pixels > MAX_UPLOAD_PIXELS) {
      throw invalid(`The ${name} part is too large.`);
    }
    // The header alone says nothing about the data: a full decode refuses a truncated file.
    await image.stats();
    return { format: meta.format, pixels };
  } catch (cause) {
    if (cause instanceof WallError) throw cause;
    throw new WallError("invalid_input", `The ${name} part is not an image.`, {
      cause,
    });
  }
}

/** The `sketch` part: a PNG within the byte and pixel limits. */
async function sketchPart(form: Record<string, unknown>): Promise<Uint8Array> {
  const bytes = new Uint8Array(
    await filePart(form, "sketch", MAX_SKETCH_BYTES).arrayBuffer(),
  );
  const { format, pixels } = await formatOf(bytes, "sketch");
  if (format !== "png") throw invalid("The sketch must be a PNG.");
  if (pixels > MAX_UPLOAD_PIXELS) throw invalid("The sketch is too large.");
  return bytes;
}

/** The `ref` parts: none to `MAX_REFS` product photos of at most `MAX_REF_BYTES` each. */
async function refParts(
  form: Record<string, unknown>,
): Promise<readonly RefImage[]> {
  const raw = form["ref"];
  const parts = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  if (parts.length > MAX_REFS) {
    throw invalid(`At most ${String(MAX_REFS)} ref parts are allowed.`);
  }
  const refs: RefImage[] = [];
  for (const part of parts) {
    if (!(part instanceof File)) throw invalid("A ref part is not a file.");
    if (part.size > MAX_REF_BYTES) {
      throw new WallError("photo_too_large", "A ref part is too large.");
    }
    const bytes = new Uint8Array(await part.arrayBuffer());
    const { format, pixels } = await formatOf(bytes, "ref");
    const contentType = REF_TYPES[format];
    if (contentType === undefined) {
      throw invalid("A ref part must be a PNG, JPEG or WebP.");
    }
    if (pixels > MAX_UPLOAD_PIXELS) throw invalid("A ref part is too large.");
    refs.push({ bytes, contentType });
  }
  return refs;
}

function specPart(form: Record<string, unknown>): RenderSpec {
  const part = form["spec"];
  if (typeof part !== "string") throw invalid("The spec part is missing.");
  let json: unknown;
  try {
    json = JSON.parse(part);
  } catch {
    throw invalid("The spec part must be JSON.");
  }
  const result = RenderSpecSchema.safeParse(json);
  if (!result.success) {
    const first = result.error.issues[0];
    throw invalid(
      `The spec part is invalid: ${first?.message ?? "wrong shape"}.`,
    );
  }
  return result.data;
}

/** The `sketch`, `ref` and `spec` parts; `spec.refs` must name every `ref` part. */
export async function renderParts(
  form: Record<string, unknown>,
): Promise<RenderForm> {
  const spec = specPart(form);
  const sketch = await sketchPart(form);
  const refs = await refParts(form);
  if (spec.refs.length !== refs.length) {
    throw invalid("The spec must name every ref part, in order.");
  }
  return { sketch, refs, spec };
}

/**
 * The `sketch` and `spec` parts of a result request (`POST /api/wall/render/:jobId/result`): the
 * same two the start carried, with no `ref` parts, so `spec.refs` is not held against them.
 */
export async function resultParts(
  form: Record<string, unknown>,
): Promise<Pick<RenderForm, "sketch" | "spec">> {
  const spec = specPart(form);
  const sketch = await sketchPart(form);
  return { sketch, spec };
}
