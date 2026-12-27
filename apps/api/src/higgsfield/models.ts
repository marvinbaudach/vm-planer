export type ModelId = "grok-imagine" | "qwen-edit" | "marketing-studio";
export type Resolution = "1k" | "2k";

export type ModelRequest = {
  readonly prompt: string;
  /** Public URLs in the order the prompt refers to them. */
  readonly imageUrls: readonly string[];
  /** Width divided by height of the area being edited. */
  readonly aspectRatio: number;
  readonly resolution?: Resolution;
};

export type ModelSpec = {
  readonly id: ModelId;
  readonly path: string;
  readonly maxReferenceImages: number;
  /**
   * Set when the model only takes a fixed list of `aspect_ratio` labels (it
   * then rounds to the nearest); undefined when it keeps the input's shape.
   */
  readonly aspectRatioLabels?: readonly string[];
  readonly buildBody: (request: ModelRequest) => Record<string, unknown>;
};

const DEFAULT_RESOLUTION: Resolution = "2k";
export const MAX_MARKETING_PROMPT_CHARS = 5000;
// The documented limit (`maxItems` of `image_urls` at
// https://docs.higgsfield.ai/docs/models/grok-image-2/generate-and-edit.md).
const GROK_MAX_REFERENCES = 10;
const QWEN_MAX_REFERENCES = 3;
const MARKETING_MAX_REFERENCES = 16;
// The documented `aspect_ratio` values without "auto": without prompt enhancement, "auto" gives a
// square image whatever the input's shape.
const MARKETING_ASPECT_RATIOS = [
  "1:1",
  "3:2",
  "2:3",
  "4:3",
  "3:4",
  "16:9",
  "9:16",
  "21:9",
] as const;
const QWEN_ASPECT_RATIOS = [
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "7:9",
  "9:7",
  "9:16",
  "16:9",
  "21:9",
] as const;

/** Width divided by height of a `w:h` label. */
export function ratioValue(label: string): number {
  const [w, h] = label.split(":").map(Number);
  if (w === undefined || h === undefined || h === 0) {
    throw new RangeError(`Bad aspect ratio label ${label}`);
  }
  return w / h;
}

/**
 * The allowed label whose ratio is nearest to `ratio`, compared on a log
 * scale so that 2:1 and 1:2 are equally far from 1:1.
 */
export function nearestAspectRatio(
  ratio: number,
  allowed: readonly string[],
): string {
  if (!Number.isFinite(ratio) || ratio <= 0) {
    throw new RangeError(
      `Aspect ratio must be a positive number, got ${String(ratio)}`,
    );
  }
  let best: string | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const label of allowed) {
    const distance = Math.abs(Math.log(ratio / ratioValue(label)));
    if (distance < bestDistance) {
      best = label;
      bestDistance = distance;
    }
  }
  if (best === undefined)
    throw new RangeError("No aspect ratios to choose from");
  return best;
}

function assertReferenceCount(
  id: ModelId,
  count: number,
  min: number,
  max: number,
): void {
  if (count < min || count > max) {
    throw new RangeError(
      `${id} takes ${String(min)}..${String(max)} reference images, got ${String(count)}`,
    );
  }
}

const grok: ModelSpec = {
  id: "grok-imagine",
  path: "xai/grok-imagine-image-2.0",
  maxReferenceImages: GROK_MAX_REFERENCES,
  buildBody: (request) => {
    assertReferenceCount(
      "grok-imagine",
      request.imageUrls.length,
      0,
      GROK_MAX_REFERENCES,
    );
    return {
      prompt: request.prompt,
      image_urls: [...request.imageUrls],
      resolution: request.resolution ?? DEFAULT_RESOLUTION,
      aspect_ratio: "auto",
      quality: "medium",
    };
  },
};

const qwenEdit: ModelSpec = {
  id: "qwen-edit",
  path: "alibaba/qwen-image-3/edit",
  maxReferenceImages: QWEN_MAX_REFERENCES,
  aspectRatioLabels: QWEN_ASPECT_RATIOS,
  buildBody: (request) => {
    assertReferenceCount(
      "qwen-edit",
      request.imageUrls.length,
      1,
      QWEN_MAX_REFERENCES,
    );
    return {
      prompt: request.prompt,
      image_urls: [...request.imageUrls],
      resolution: request.resolution ?? DEFAULT_RESOLUTION,
      aspect_ratio: nearestAspectRatio(request.aspectRatio, QWEN_ASPECT_RATIOS),
      // Qwen rewrites prompts by default; we want ours verbatim.
      prompt_extend: false,
    };
  },
};

const marketingStudio: ModelSpec = {
  id: "marketing-studio",
  path: "marketing-studio/image",
  maxReferenceImages: MARKETING_MAX_REFERENCES,
  aspectRatioLabels: MARKETING_ASPECT_RATIOS,
  buildBody: (request) => {
    assertReferenceCount(
      "marketing-studio",
      request.imageUrls.length,
      0,
      MARKETING_MAX_REFERENCES,
    );
    if (request.prompt.length > MAX_MARKETING_PROMPT_CHARS) {
      throw new RangeError(
        `marketing-studio prompts are limited to ${String(MAX_MARKETING_PROMPT_CHARS)} characters, got ${String(request.prompt.length)}`,
      );
    }
    return {
      prompt: request.prompt,
      image_urls: [...request.imageUrls],
      // Up to 16 references are only accepted without prompt enhancement.
      enhance_prompt: false,
      quality: "medium",
      resolution: request.resolution ?? DEFAULT_RESOLUTION,
      aspect_ratio: nearestAspectRatio(
        request.aspectRatio,
        MARKETING_ASPECT_RATIOS,
      ),
    };
  },
};

export const MODELS: Readonly<Record<ModelId, ModelSpec>> = {
  "grok-imagine": grok,
  "qwen-edit": qwenEdit,
  "marketing-studio": marketingStudio,
};

export const MODEL_IDS: readonly ModelId[] = [
  "grok-imagine",
  "qwen-edit",
  "marketing-studio",
];

export function isModelId(value: string): value is ModelId {
  return (MODEL_IDS as readonly string[]).includes(value);
}

/** Candidates for clearing, best guess first. */
export const CLEAR_MODEL_CANDIDATES: readonly ModelId[] = [
  "qwen-edit",
  "grok-imagine",
];

/**
 * Candidates for rendering, best guess first. qwen-edit only fits when the
 * call has at most three references: use `supportsReferenceCount`.
 */
export const RENDER_MODEL_CANDIDATES: readonly ModelId[] = [
  "grok-imagine",
  "marketing-studio",
  "qwen-edit",
];

export function supportsReferenceCount(id: ModelId, count: number): boolean {
  return count <= MODELS[id].maxReferenceImages;
}

export type VideoModelId = "seedance-2.5-720p";

/** What a video model is asked for: the picture it animates, and what the camera does. */
export type VideoRequest = {
  readonly prompt: string;
  /** Exactly one public URL: the first frame. */
  readonly imageUrls: readonly string[];
};

export type VideoModelSpec = {
  readonly id: VideoModelId;
  readonly path: string;
  readonly buildBody: (request: VideoRequest) => Record<string, unknown>;
};

const SEEDANCE_MIN_PROMPT_CHARS = 1;
const SEEDANCE_DURATION_SECONDS = 8;
const SEEDANCE_RESOLUTION = "720p";

/**
 * Seedance 2.5 at 720p, image to video: the request of the paid probe of 5 Dec 2026. The prompt has no documented upper bound and is the
 * server's own text. Not part of `MODELS`, so the candidate lists of the image models stay as
 * they are.
 */
export const SEEDANCE_VIDEO: VideoModelSpec = {
  id: "seedance-2.5-720p",
  path: "bytedance/seedance-2.5/image-to-video",
  buildBody: (request) => {
    if (request.imageUrls.length !== 1) {
      throw new RangeError(
        `seedance-2.5-720p takes exactly 1 image, got ${String(request.imageUrls.length)}`,
      );
    }
    if (request.prompt.length < SEEDANCE_MIN_PROMPT_CHARS) {
      throw new RangeError(
        `seedance-2.5-720p prompts take at least ${String(SEEDANCE_MIN_PROMPT_CHARS)} character, got ${String(request.prompt.length)}`,
      );
    }
    return {
      prompt: request.prompt,
      image_url: request.imageUrls[0],
      duration: SEEDANCE_DURATION_SECONDS,
      resolution: SEEDANCE_RESOLUTION,
      generate_audio: false,
    };
  },
};

export const VIDEO_MODELS: Readonly<Record<VideoModelId, VideoModelSpec>> = {
  "seedance-2.5-720p": SEEDANCE_VIDEO,
};
