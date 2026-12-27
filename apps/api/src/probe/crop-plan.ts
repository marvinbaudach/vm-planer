import {
  MODELS,
  nearestAspectRatio,
  ratioValue,
} from "../higgsfield/models.ts";
import type { ModelId } from "../higgsfield/models.ts";
import { growToAspectRatio, regionToPixels } from "../image/region.ts";
import type { ImageSize, PixelRect, Region01 } from "../image/region.ts";

export type CropPlan = {
  /** The crop sent to the models (region plus margin, possibly grown to a supported ratio). */
  readonly cropRect: PixelRect;
  /** The region itself, without margin. */
  readonly regionRect: PixelRect;
  /** The ratio label the crop was grown to; undefined when it was left as it is. */
  readonly grownTo: string | undefined;
};

/**
 * Takes the strip between `rect` and a border of the photo into `rect` where
 * that strip is thinner than `fraction` of the region's size on that axis. A
 * crop edge that close to the border tends to cut through furniture standing
 * below or beside the region, and the cut shows in the pasted render.
 */
function snapToBorders(
  rect: PixelRect,
  regionRect: PixelRect,
  image: ImageSize,
  fraction: number,
): PixelRect {
  const reachX = regionRect.width * fraction;
  const reachY = regionRect.height * fraction;
  const left = rect.left < reachX ? 0 : rect.left;
  const top = rect.top < reachY ? 0 : rect.top;
  const right =
    image.width - (rect.left + rect.width) < reachX
      ? image.width
      : rect.left + rect.width;
  const bottom =
    image.height - (rect.top + rect.height) < reachY
      ? image.height
      : rect.top + rect.height;
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Cuts the crop for a run. A model that only knows a fixed list of ratio
 * labels (qwen-edit) rounds the crop's ratio to the nearest label and returns
 * an image of that shape, which would then be squeezed back into the crop. So
 * the margin is grown to that label first, as far as the photo allows. One crop
 * serves every model of the run, hence the choice is made once, from the first
 * of `models` with a fixed list. Before that, the margin crop takes in the
 * rest of the photo on every side where little of it is left (see
 * `snapToBorders`); `borderSnapFraction` 0 turns that off.
 *
 * Everything that depends on the crop (the sketch offset, the fixture
 * positions in the prompt) must be computed from the returned `cropRect`.
 */
export function planCrop(
  region: Region01,
  image: ImageSize,
  marginFraction: number,
  models: readonly ModelId[],
  borderSnapFraction = 0,
): CropPlan {
  const regionRect = regionToPixels(region, image, 0);
  const marginal = snapToBorders(
    regionToPixels(region, image, marginFraction),
    regionRect,
    image,
    borderSnapFraction,
  );
  const labels = models
    .map((id) => MODELS[id].aspectRatioLabels)
    .find((list) => list !== undefined);
  if (labels === undefined) {
    return { cropRect: marginal, regionRect, grownTo: undefined };
  }
  const label = nearestAspectRatio(marginal.width / marginal.height, labels);
  const grown = growToAspectRatio(marginal, image, ratioValue(label));
  // Rounding to whole pixels can leave a tiny crop nearer to another label: then growing gained nothing.
  const sticks =
    grown !== marginal &&
    nearestAspectRatio(grown.width / grown.height, labels) === label;
  return sticks
    ? { cropRect: grown, regionRect, grownTo: label }
    : { cropRect: marginal, regionRect, grownTo: undefined };
}
