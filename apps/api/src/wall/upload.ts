import { FixtureTypeSchema, RegionSchema, type Region } from "@vm-planner/wall";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import sharp from "sharp";
import type { Metadata } from "sharp";
import { z } from "zod";
import {
  MAX_DETECTED,
  MULTIPART_OVERHEAD_BYTES,
  WORKING_PHOTO_MAX_SIDE,
} from "./config.ts";
import { WallError } from "./errors.ts";

/**
 * What the page sends for each entry of `detected`: no id, the user's `keep`. `y` and `height` (the box's vertical extent) and `empty` (the
 * detection reported no merchandise) are optional. Extra
 * keys, such as an id, are ignored.
 */
const DetectedInputSchema = z.object({
  type: FixtureTypeSchema,
  x: z.number().min(0).max(1),
  width: z.number().gt(0).max(1),
  keep: z.boolean(),
  y: z.number().min(0).max(1).optional(),
  height: z.number().min(0).max(1).optional(),
  empty: z.boolean().optional(),
});
const DetectedListSchema = z.array(DetectedInputSchema).max(MAX_DETECTED);

export type DetectedInput = z.infer<typeof DetectedInputSchema>;

export type WallForm = Record<string, unknown>;

const invalid = (message: string): WallError =>
  new WallError("invalid_input", message);

/**
 * Refuses a body above `maxFileBytes` plus the multipart framing with
 * `photo_too_large`. Mount it after `requireAccess`, so a request without
 * a cookie is 401 whatever its size.
 */
export function wallBodyLimit(maxFileBytes: number): MiddlewareHandler {
  return bodyLimit({
    maxSize: maxFileBytes + MULTIPART_OVERHEAD_BYTES,
    onError: () => {
      throw new WallError("photo_too_large", "The photo is too large.");
    },
  });
}

/** The parts of a `multipart/form-data` body; a body that cannot be read is `invalid_input`. */
export async function readForm(c: Context): Promise<WallForm> {
  try {
    return await c.req.parseBody();
  } catch (cause) {
    throw new WallError(
      "invalid_input",
      "The body must be multipart form data.",
      {
        cause,
      },
    );
  }
}

/** The `photo` part: a file of at most `maxBytes`. */
export function photoPart(form: WallForm, maxBytes: number): File {
  const part = form["photo"];
  if (!(part instanceof File)) throw invalid("The photo part is missing.");
  if (part.size > maxBytes) {
    throw new WallError("photo_too_large", "The photo is too large.");
  }
  return part;
}

function jsonPart(form: WallForm, name: string): unknown {
  const part = form[name];
  if (typeof part !== "string") throw invalid(`The ${name} part is missing.`);
  try {
    return JSON.parse(part);
  } catch {
    throw invalid(`The ${name} part must be JSON.`);
  }
}

function parsed<T>(result: z.ZodSafeParseResult<T>, name: string): T {
  if (!result.success) {
    const first = result.error.issues[0];
    throw invalid(
      `The ${name} part is invalid: ${first?.message ?? "wrong shape"}.`,
    );
  }
  return result.data;
}

/** The `region` part, as `RegionSchema`. */
export function regionPart(form: WallForm): Region {
  return parsed(RegionSchema.safeParse(jsonPart(form, "region")), "region");
}

/** The `detected` part: at most `MAX_DETECTED` entries of `{ type, x, width, keep, y?, height?, empty? }`. */
export function detectedPart(form: WallForm): DetectedInput[] {
  return parsed(
    DetectedListSchema.safeParse(jsonPart(form, "detected")),
    "detected",
  );
}

/** The `detected` part when it may be absent: absent is an empty list, an invalid one is `invalid_input`. */
export function optionalDetectedPart(form: WallForm): DetectedInput[] {
  return form["detected"] === undefined ? [] : detectedPart(form);
}

/**
 * The optional `removeUnlisted` part: `"true"` or `"false"`. Absent is `false`: a client that
 * does not know the option gets the merchandise-only clearing.
 */
export function removeUnlistedPart(form: WallForm): boolean {
  const part = form["removeUnlisted"];
  if (part === undefined) return false;
  return (
    parsed(z.enum(["true", "false"]).safeParse(part), "removeUnlisted") ===
    "true"
  );
}

/**
 * The working-photo rule of `detect` and `clear`: a PNG with both sides at
 * most `WORKING_PHOTO_MAX_SIDE`. Reads the header only. Anything else,
 * including bytes sharp cannot read, is `invalid_input`.
 */
export async function assertWorkingPhoto(bytes: Uint8Array): Promise<void> {
  let meta: Metadata;
  try {
    meta = await sharp(bytes).metadata();
  } catch (cause) {
    throw new WallError("invalid_input", "The photo is not a readable PNG.", {
      cause,
    });
  }
  if (meta.format !== "png") throw invalid("The photo must be a PNG.");
  if (
    meta.width > WORKING_PHOTO_MAX_SIDE ||
    meta.height > WORKING_PHOTO_MAX_SIDE
  ) {
    throw invalid(
      `The photo must be at most ${String(WORKING_PHOTO_MAX_SIDE)} px on each side.`,
    );
  }
}
