import { ForegroundSchema, type Foreground } from "@vm-planner/wall";
import type { Context } from "hono";
import { MAX_WORKING_PHOTO_BYTES } from "./config.ts";
import { WallError } from "./errors.ts";
import { FULL_FOREGROUND } from "./video-prompt.ts";

export type VideoForm = {
  readonly image: Uint8Array;
  readonly foreground: Foreground;
};

function foregroundPart(part: unknown): Foreground {
  if (part === undefined) return FULL_FOREGROUND;
  const invalid = (message: string): WallError =>
    new WallError("invalid_input", message);
  if (typeof part !== "string") {
    throw invalid("The foreground part must be JSON.");
  }
  let json: unknown;
  try {
    json = JSON.parse(part);
  } catch {
    throw invalid("The foreground part must be JSON.");
  }
  const result = ForegroundSchema.safeParse(json);
  if (!result.success) {
    const first = result.error.issues[0];
    throw invalid(
      `The foreground part is invalid: ${first?.message ?? "wrong shape"}.`,
    );
  }
  return result.data;
}

/**
 * The body of `POST /api/wall/video`: a file named `image` of at most `MAX_WORKING_PHOTO_BYTES`,
 * and optionally a JSON part `foreground` (`{ mannequin, table }`); without it the prompt names
 * both. A part that occurs twice is not a single value, so it is refused.
 */
export async function readVideoForm(c: Context): Promise<VideoForm> {
  let form: Record<string, unknown>;
  try {
    form = await c.req.parseBody({ all: true });
  } catch (cause) {
    throw new WallError(
      "invalid_input",
      "The body must be multipart form data.",
      { cause },
    );
  }
  const part = form["image"];
  if (!(part instanceof File)) {
    throw new WallError("invalid_input", "The image part is missing.");
  }
  if (part.size > MAX_WORKING_PHOTO_BYTES) {
    throw new WallError("photo_too_large", "The image is too large.");
  }
  const foreground = foregroundPart(form["foreground"]);
  return { image: new Uint8Array(await part.arrayBuffer()), foreground };
}
