import {
  frameShape,
  insideShape,
  normalizeBox,
  type Depth,
  type Region,
  type ShapePoint,
} from "@vm-planner/wall";
import { openImage } from "../image/open.ts";
import { readImageSize, regionToPixels } from "../image/region.ts";
import {
  ModelTimeoutError,
  ModelUnavailableError,
  type ModelClient,
  type ModelRequest,
} from "../model/types.ts";
import {
  DETECT_JPEG_QUALITY,
  DETECT_IMAGE_MAX_SIDE,
  MAX_DETECTED,
  MIN_DETECTED_WIDTH,
} from "./config.ts";
import {
  DETECT_SYSTEM,
  DETECT_TOOL,
  DETECT_USER_TEXT,
  ReportedFixturesSchema,
  type ReportedFixtures,
} from "./detect-prompt.ts";
import { WallError } from "./errors.ts";
import type { BoxDepths, DepthEstimator } from "../depth/estimator.ts";
import type {
  BoxOutliner,
  Outline,
  OutlineBox,
  Outliner,
} from "../segment/types.ts";

/** One entry of the `detect` answer: fractions of the region's width. */
export type DetectedEntry = ReportedFixtures["fixtures"][number];

/**
 * A detected entry, with the outline that follows the object and the depth
 * measured for it (against the wall or in front of it) when there is one.
 */
export type OutlinedEntry = DetectedEntry & {
  outline?: Outline;
  depth?: Depth;
};

/** What `detectFixtures` may use besides the vision model. */
export type OutlineOptions = {
  /** Without it no entry has an outline. */
  outliner?: Outliner | undefined;
  /** Without it no entry has a depth. */
  depth?: DepthEstimator | undefined;
  /** The request's signal: it ends the outline and depth steps early. */
  signal?: AbortSignal | undefined;
};

/** The model is asked once, and once more when its answer is unusable. */
const MAX_ATTEMPTS = 2;

/** The region without margin, fitted into `DETECT_IMAGE_MAX_SIDE` (never enlarged), as JPEG. */
async function regionJpeg(photo: Uint8Array, region: Region): Promise<Buffer> {
  const rect = regionToPixels(region, await readImageSize(photo), 0);
  return (await openImage(photo))
    .rotate()
    .extract(rect)
    .resize({
      width: DETECT_IMAGE_MAX_SIDE,
      height: DETECT_IMAGE_MAX_SIDE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: DETECT_JPEG_QUALITY })
    .toBuffer();
}

/** The centre of the entry's box lies in the shape; an entry without a box has no centre and stays. */
function centreInside(
  entry: DetectedEntry,
  shape: readonly ShapePoint[],
): boolean {
  if (entry.y === undefined || entry.height === undefined) return true;
  return insideShape(shape, {
    x: entry.x + entry.width / 2,
    y: entry.y + entry.height / 2,
  });
}

/**
 * Brings the model's list into the contract shape: entries with `0 <= x < 1`
 * and `width > 0` only, `width` cut to `1 - x`, nothing narrower than
 * `MIN_DETECTED_WIDTH`, sorted by `x`, at most `MAX_DETECTED`. The vertical
 * extent (`y`, `height`) is cut to the region, or left out when it makes no
 * sense; the entry stays. `empty` is carried only as `true`. With `shape` (the frame's shape in fractions of the
 * frame) an entry whose box centre lies outside it is dropped, before the cut
 * to `MAX_DETECTED`; an entry without a box stays.
 */
export function normalizeDetected(
  reported: readonly DetectedEntry[],
  shape?: readonly ShapePoint[],
): DetectedEntry[] {
  return reported
    .filter(
      (entry) =>
        Number.isFinite(entry.x) &&
        Number.isFinite(entry.width) &&
        entry.x >= 0 &&
        entry.x < 1 &&
        entry.width > 0,
    )
    .map(({ type, x, width, y, height, empty }) => ({
      type,
      x,
      width: Math.min(width, 1 - x),
      ...normalizeBox(y, height),
      ...(empty === true ? { empty: true } : {}),
    }))
    .filter((entry) => entry.width >= MIN_DETECTED_WIDTH)
    .filter((entry) => shape === undefined || centreInside(entry, shape))
    .sort((a, b) => a.x - b.x)
    .slice(0, MAX_DETECTED);
}

/** Starts the outliner and the depth estimator on the frame; one that fails to start leaves its part out. */
function startMeasuring(
  photo: Uint8Array,
  region: Region,
  options: OutlineOptions,
): { outline?: BoxOutliner; depth?: BoxDepths } {
  const start = <T>(make: (() => T) | undefined): T | undefined => {
    try {
      return make?.();
    } catch {
      return undefined;
    }
  };
  const { outliner, depth, signal } = options;
  const outline = start(
    outliner === undefined ? undefined : () => outliner(photo, region, signal),
  );
  const depths = start(
    depth === undefined ? undefined : () => depth(photo, region, signal),
  );
  return {
    ...(outline === undefined ? {} : { outline }),
    ...(depths === undefined ? {} : { depth: depths }),
  };
}

/** The entries that have a box, with their place in the list. */
function boxedEntries(
  entries: readonly DetectedEntry[],
): { index: number; box: OutlineBox }[] {
  return entries.flatMap((entry, index) =>
    entry.y === undefined || entry.height === undefined
      ? []
      : [
          {
            index,
            box: {
              x: entry.x,
              y: entry.y,
              width: entry.width,
              height: entry.height,
            },
          },
        ],
  );
}

/** What `step` made for each box, or nothing at all when it rejects. */
async function resultsOf<T>(
  step: (boxes: readonly OutlineBox[]) => Promise<readonly (T | undefined)[]>,
  boxes: readonly OutlineBox[],
): Promise<readonly (T | undefined)[]> {
  try {
    return await step(boxes);
  } catch {
    return [];
  }
}

/**
 * Adds an outline and a depth to every entry that has a box and for which the
 * outliner or the estimator made one; both steps run at the same time.
 */
async function withMeasures(
  entries: readonly DetectedEntry[],
  steps: { outline?: BoxOutliner; depth?: BoxDepths },
): Promise<OutlinedEntry[]> {
  const boxed = boxedEntries(entries);
  if (boxed.length === 0) return [...entries];
  const boxes = boxed.map(({ box }) => box);
  const [outlines, depths] = await Promise.all([
    steps.outline === undefined ? [] : resultsOf(steps.outline, boxes),
    steps.depth === undefined ? [] : resultsOf(steps.depth, boxes),
  ]);
  const position = new Map(boxed.map(({ index }, at) => [index, at]));
  return entries.map((entry, index) => {
    const at = position.get(index);
    const outline = at === undefined ? undefined : outlines[at];
    const depth = at === undefined ? undefined : depths[at];
    return {
      ...entry,
      ...(outline === undefined ? {} : { outline }),
      ...(depth === undefined ? {} : { depth }),
    };
  });
}

/**
 * Lists the furniture in `region` of the working photo, each entry with an
 * outline when `options.outliner` can make one and, when `options.depth` can,
 * with a depth (`wall` or `front`). Both start before the model is asked, so
 * their model runs meanwhile; whatever goes wrong there never changes the
 * answer. The depth map is computed even when the model returns no entry with
 * a box: that costs one wasted run. An answer without a tool call,
 * or with an invalid one, is asked for once more; then the list is empty. A
 * model timeout is `model_timeout`, a failed model call `model_failed`.
 */
export async function detectFixtures(
  photo: Uint8Array,
  region: Region,
  model: ModelClient,
  options: OutlineOptions = {},
): Promise<OutlinedEntry[]> {
  const steps = startMeasuring(photo, region, options);
  const entries = await askModel(photo, region, model);
  return steps.outline === undefined && steps.depth === undefined
    ? entries
    : withMeasures(entries, steps);
}

async function askModel(
  photo: Uint8Array,
  region: Region,
  model: ModelClient,
): Promise<DetectedEntry[]> {
  const jpeg = await regionJpeg(photo, region);
  const shape = frameShape(region);
  const request: ModelRequest = {
    system: [DETECT_SYSTEM],
    messages: [
      {
        role: "user",
        text: DETECT_USER_TEXT,
        image: { mediaType: "image/jpeg", base64: jpeg.toString("base64") },
      },
    ],
    tool: DETECT_TOOL,
  };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let input: unknown;
    try {
      input = (await model.callTool(request)).toolCall?.input;
    } catch (error) {
      if (error instanceof ModelTimeoutError) {
        throw new WallError(
          "model_timeout",
          "The model did not answer in time.",
          {
            cause: error,
          },
        );
      }
      if (error instanceof ModelUnavailableError) {
        throw new WallError("model_failed", "The model call failed.", {
          cause: error,
        });
      }
      throw error;
    }
    const parsed = ReportedFixturesSchema.safeParse(input);
    if (parsed.success) {
      return normalizeDetected(parsed.data.fixtures, shape);
    }
  }
  return [];
}
