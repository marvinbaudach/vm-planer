import type { ModelId, VideoModelId } from "../higgsfield/models.ts";

const MEBIBYTE = 1024 * 1024;
const MS_PER_SECOND = 1000;

/** The image model that clears the area. `qwen-edit` is not usable: the live API rejects its request (HTTP 400). */
export const CLEAR_MODEL: ModelId = "grok-imagine";
/**
 * The image model that renders the arrangement. The choice rests on a comparison run of 25 Nov
 * 2026, in which grok-imagine rebuilt the room while the GPT-Image-based marketing-studio kept
 * architecture and camera; three live runs through this client on the same day confirmed it. A
 * one-line switch.
 */
export const RENDER_MODEL: ModelId = "marketing-studio";
/** The model that turns a render into a clip. */
export const VIDEO_MODEL: VideoModelId = "seedance-2.5-720p";
/** The crop sent to the image model: the frame plus this share of its size on every side. */
export const MARGIN_FRACTION = 0.15;
/**
 * The render's crop reaches a border of the photo when the strip left between them is thinner
 * than this share of the frame's size on that axis, so that it does not cut through furniture.
 * At 0.5 the live run of 2026-11-27 kept a 555 px strip beside a 950 px frame; the crop edge cut a
 * table and a rack there, and the model's slightly shifted copy showed as a step. The detection
 * sees only the frame, so where furniture ends outside it is unknown: the edge goes to the border.
 */
export const RENDER_BORDER_SNAP_FRACTION = 0.75;
/** The blend at the pasted edge, inside the frame (clear). */
export const FEATHER_PX = 6;
/**
 * How far a kept, empty fixture's held area reaches past its box, as a share of the frame's width
 * and height on each side. The boxes come from a vision model and sit a few pixels off, so a
 * box taken as it is would leave a rim of the model's pixels around the piece.
 */
export const KEEP_PAD_FRACTION = 0.02;
/** The render's blend into the photo along the crop's edge: this share of the crop's shorter side, in the margin, within the bounds. */
export const RENDER_FEATHER_FRACTION = 0.04;
export const RENDER_FEATHER_MIN_PX = 6;
export const RENDER_FEATHER_MAX_PX = 48;

/** The working photo (the answer of `photo`, the input of `detect` and `clear`). */
export const WORKING_PHOTO_MAX_SIDE = 2048;
export const MAX_WORKING_PHOTO_BYTES = 16 * MEBIBYTE;

/** What `photo` accepts. */
export const MAX_UPLOAD_BYTES = 20 * MEBIBYTE;
export const MAX_UPLOAD_PIXELS = 25_000_000;
/** Room for the multipart framing around the file and the other parts. */
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export const DETECT_IMAGE_MAX_SIDE = 1568;
export const DETECT_JPEG_QUALITY = 85;
export const MAX_DETECTED = 8;
/** A detected entry narrower than this (a share of the image width) is noise. */
export const MIN_DETECTED_WIDTH = 0.02;

/** The clip the video route downloads and answers. */
export const MAX_VIDEO_BYTES = 50 * MEBIBYTE;
/** What `render` accepts besides the photo: the sketch of the region and up to eight product photos. */
export const MAX_SKETCH_BYTES = 8 * MEBIBYTE;
export const MAX_REFS = 8;
export const MAX_REF_BYTES = 2 * MEBIBYTE;
export const MAX_REF_NAME_CHARS = 100;
export const MAX_COLOR_NAME_CHARS = 60;
export const MAX_NOTE_CHARS = 300;
/** What `arrange` accepts and answers. */
export const MAX_ARRANGE_GUIDELINE_CHARS = 2000;
export const MAX_ARRANGE_FIXTURES = 24;
export const MAX_ARRANGE_SLOTS = 60;
export const MAX_ARRANGE_BODY_BYTES = 32 * 1024;
export const MAX_REASON_CHARS = 140;
export const MAX_ARRANGE_NOTE_CHARS = 240;
export const MAX_ARRANGE_NOTES = 6;
/** One model attempt of `arrange`; the page waits 100 s for at most two. */
export const ARRANGE_TIMEOUT_MS = 45 * MS_PER_SECOND;
/** What `render/check` answers: findings per answer and the characters of each part. */
export const MAX_CHECK_FINDINGS = 8;
export const MAX_FINDING_TEXT_CHARS = 140;
export const MAX_FINDING_FIX_CHARS = 160;
/** What the render's spec carries as `corrections`: strings per render and characters each. */
export const MAX_CORRECTIONS = 4;
export const MAX_CORRECTION_CHARS = 160;
/** One model attempt of the check; the page waits 100 s for at most two. */
export const CHECK_TIMEOUT_MS = 45 * MS_PER_SECOND;
/** The two pictures the check sends: the sketch as it is, the render's region fitted into this side. */
export const CHECK_IMAGE_MAX_SIDE = 1568;
export const CHECK_JPEG_QUALITY = 85;
/** Above this longer side the crop is asked for at 2k, otherwise at 1k. */
export const CLEAR_2K_MIN_SIDE = 1024;

export type WallLimit = {
  readonly perIpHourly: number;
  readonly globalDaily: number;
};

export type WallRoute =
  | "photo"
  | "detect"
  | "clear"
  | "render"
  | "renderCheck"
  | "arrange"
  | "video"
  | "videoPoll"
  | "videoCancel"
  | "renderPoll"
  | "renderResult"
  | "renderCancel"
  | "clearPoll"
  | "clearResult"
  | "clearCancel";

/** Count limits per IP per hour and per UTC day, one pair per route. */
export const WALL_LIMITS: Readonly<Record<WallRoute, WallLimit>> = {
  photo: { perIpHourly: 30, globalDaily: 300 },
  detect: { perIpHourly: 60, globalDaily: 600 },
  clear: { perIpHourly: 20, globalDaily: 60 },
  render: { perIpHourly: 10, globalDaily: 30 },
  renderCheck: { perIpHourly: 20, globalDaily: 60 },
  arrange: { perIpHourly: 30, globalDaily: 200 },
  video: { perIpHourly: 3, globalDaily: 5 },
  // A clip needs about 50 polls, at most 120.
  videoPoll: { perIpHourly: 600, globalDaily: 20_000 },
  videoCancel: { perIpHourly: 60, globalDaily: 2000 },
  // A render or a clear takes 50 to 100 s, polled every 3 s.
  renderPoll: { perIpHourly: 600, globalDaily: 20_000 },
  renderResult: { perIpHourly: 60, globalDaily: 2000 },
  renderCancel: { perIpHourly: 60, globalDaily: 2000 },
  clearPoll: { perIpHourly: 600, globalDaily: 20_000 },
  clearResult: { perIpHourly: 60, globalDaily: 2000 },
  clearCancel: { perIpHourly: 60, globalDaily: 2000 },
};
