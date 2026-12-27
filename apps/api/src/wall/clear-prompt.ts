import type { PixelRect } from "../image/region.ts";
import {
  clearPromptFor,
  FIXTURE_NAMES,
  merchandiseOnlyPromptFor,
  removalLine,
} from "../probe/prompts.ts";
import type { DetectedInput } from "./upload.ts";

const PERCENT = 100;

/**
 * An entry written for the model: its name and where it stands, in percent of
 * the crop's width (the image the model sees), not of the frame. The entry's
 * own `x` and `width` are fractions of the frame, so they are mapped through
 * the two rectangles.
 */
function describe(
  entry: DetectedInput,
  cropRect: PixelRect,
  regionRect: PixelRect,
): string {
  const from =
    (regionRect.left - cropRect.left + entry.x * regionRect.width) /
    cropRect.width;
  const to = from + (entry.width * regionRect.width) / cropRect.width;
  const percent = (fraction: number): string =>
    String(Math.round(fraction * PERCENT));
  return `a ${FIXTURE_NAMES[entry.type]} between ${percent(from)} % and ${percent(to)} % of the image width from the left`;
}

/**
 * The clear prompt with the kept and the unchecked fixtures written from the entries. By
 * default only the merchandise and the unchecked fixtures go; with `removeUnlisted` it is the
 * probe's prompt, which also removes every fixture that is not listed.
 */
export function buildWallClearPrompt(
  detected: readonly DetectedInput[],
  cropRect: PixelRect,
  regionRect: PixelRect,
  removeUnlisted = false,
): string {
  const lines = (keep: boolean): string[] =>
    detected
      .filter((entry) => entry.keep === keep)
      .map((entry) => describe(entry, cropRect, regionRect));
  const kept = lines(true);
  const removed = lines(false);
  return removeUnlisted
    ? clearPromptFor(kept, removed.length === 0 ? [] : [removalLine(removed)])
    : merchandiseOnlyPromptFor(kept, removed);
}
