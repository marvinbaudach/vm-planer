import sharp from "sharp";
import type { Metadata } from "sharp";
import { toUploadPng } from "../image/prepare.ts";
import { MAX_UPLOAD_PIXELS, WORKING_PHOTO_MAX_SIDE } from "./config.ts";
import { WallError } from "./errors.ts";

const UPLOAD_FORMATS: readonly string[] = ["jpeg", "png"];

const unsupported = (cause?: unknown): WallError =>
  new WallError("unsupported_photo", "Only JPEG and PNG photos are accepted.", {
    cause,
  });

/**
 * Reads the header of an upload. Only JPEG and PNG pass (`unsupported_photo`,
 * also when the header cannot be read); more than `MAX_UPLOAD_PIXELS` is
 * `photo_too_large`. Nothing is decoded here.
 */
export async function inspectImage(
  bytes: Uint8Array,
): Promise<{ width: number; height: number }> {
  let meta: Metadata;
  try {
    meta = await sharp(bytes).metadata();
  } catch (cause) {
    throw unsupported(cause);
  }
  if (!UPLOAD_FORMATS.includes(meta.format)) throw unsupported();
  if (meta.width * meta.height > MAX_UPLOAD_PIXELS) {
    throw new WallError("photo_too_large", "The photo has too many pixels.");
  }
  return { width: meta.width, height: meta.height };
}

/**
 * The working photo: EXIF rotation applied, longer side at most
 * `WORKING_PHOTO_MAX_SIDE`, never enlarged, PNG. A file whose header is fine
 * but whose data cannot be decoded is `unsupported_photo`.
 */
export async function toWorkingPhoto(bytes: Uint8Array): Promise<Buffer> {
  try {
    return await toUploadPng(bytes, WORKING_PHOTO_MAX_SIDE);
  } catch (cause) {
    throw unsupported(cause);
  }
}
