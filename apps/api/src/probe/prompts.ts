import type { PixelRect } from "../image/region.ts";
import type { CaseSpec, FixtureSpec, PlacementSpec } from "./case.ts";

/** Reference slots before the product photos: cleared area, sketch. */
const FIRST_PRODUCT_IMAGE = 3;

export const FIXTURE_NAMES: Readonly<Record<FixtureSpec["type"], string>> = {
  rail: "clothing rail",
  mannequin: "mannequin",
  table: "display table",
  shelf: "shelf unit",
  cabinet: "cabinet",
};

export const DISPLAY_WORDS: Readonly<Record<PlacementSpec["display"], string>> =
  {
    hanging_front: "hanging on hangers, facing the viewer",
    hanging_side: "hanging on hangers, turned sideways to the viewer",
    folded_single: "one piece folded neatly",
    folded_stack: "folded pieces stacked",
    flat: "laid out flat",
    worn: "worn by the mannequin",
    standing: "standing upright on its own",
  };

const COOL_KELVIN = 5200;
const NEUTRAL_KELVIN = 4200;
const WARM_WHITE_KELVIN = 3200;
const DIM_INTENSITY = 40;
const MEDIUM_INTENSITY = 70;

/**
 * Distinct product indices in first-use order. The probe uploads exactly
 * these photos, in this order, as images 3 and up.
 */
export function referencedProducts(spec: CaseSpec): readonly number[] {
  return [
    ...new Set(spec.placements.map((placement) => placement.productIndex)),
  ];
}

export function describeLight(light: CaseSpec["light"]): string {
  const colour =
    light.kelvin < WARM_WHITE_KELVIN
      ? "warm spotlight"
      : light.kelvin < NEUTRAL_KELVIN
        ? "warm white light"
        : light.kelvin < COOL_KELVIN
          ? "neutral white light"
          : "cool daylight-like light";
  const brightness =
    light.intensity < DIM_INTENSITY
      ? "low brightness"
      : light.intensity < MEDIUM_INTENSITY
        ? "medium brightness"
        : "high brightness";
  return `${colour}, ${brightness} (${String(light.kelvin)} K, ${String(light.intensity)} %)`;
}

/** What the full clear prompt takes out besides merchandise and furniture; a kept fixture is not touched. */
const SIGNS_AND_RUGS_LINE =
  "Also remove brand signs, lettering and logos on the wall, and rugs, decorations, plants and price tags, even a rug under a fixture that stays: the rug goes, the fixture stays. Continue the wall and floor behind them seamlessly.";

/**
 * The clear prompt for fixtures that stay, each described in plain language.
 * `afterKept` are further lines placed right after the sentence about them.
 */
export function clearPromptFor(
  keptFixtures: readonly string[],
  afterKept: readonly string[] = [],
): string {
  const kept =
    keptFixtures.length === 0
      ? "There are no fixtures to keep: remove every fixture as well."
      : `Keep exactly these fixtures in place and leave them completely empty, with nothing hanging on, standing on or lying on them: ${keptFixtures.join("; ")}.`;
  return [
    "Edit this photo of a shop wall area.",
    "Remove all merchandise: every garment, hanger, accessory and price tag.",
    "Remove all furniture and fixtures that are not listed below.",
    kept,
    ...afterKept,
    SIGNS_AND_RUGS_LINE,
    "Where something was removed, show the wall, floor and shadows that would be behind it.",
    "Leave the wall, floor, ceiling, lighting, colours, camera perspective and framing exactly as they are.",
    "Do not add people, text or new objects.",
  ].join("\n");
}

/** The line that names the fixtures to take out, as the model reads it. */
export function removalLine(removedFixtures: readonly string[]): string {
  return `Remove these fixtures completely: ${removedFixtures.join("; ")}.`;
}

/**
 * The clear prompt that takes out the merchandise only: everything else in the picture stays as
 * it is, except the fixtures named for removal. Unlike `clearPromptFor` it never says that
 * unlisted furniture goes, and an empty list of kept fixtures says nothing at all.
 */
export function merchandiseOnlyPromptFor(
  keptFixtures: readonly string[],
  removedFixtures: readonly string[],
): string {
  const exception =
    removedFixtures.length === 0
      ? "."
      : ", except the fixtures named below for removal.";
  return [
    "Edit this photo of a shop wall area.",
    "Remove only the merchandise: every garment, shoe, bag, accessory, folded item, hanger and price tag, and anything else displayed for sale.",
    `Keep every piece of furniture, fixture, decoration, plant and architectural element exactly as it is: in the same place, with the same shape, material and colour. Do not remove, move, redraw or replace any of them${exception}`,
    ...(keptFixtures.length === 0
      ? []
      : [
          `These fixtures stay in place and must be left completely empty, with nothing hanging on, standing on or lying on them: ${keptFixtures.join("; ")}.`,
        ]),
    ...(removedFixtures.length === 0 ? [] : [removalLine(removedFixtures)]),
    "Where merchandise or a fixture was removed, show the wall, floor and shadows that would be behind it.",
    "Leave the wall, floor, ceiling, lighting, colours, camera perspective and framing exactly as they are.",
    "Do not add people, text or new objects.",
  ].join("\n");
}

export function buildClearPrompt(spec: CaseSpec): string {
  return clearPromptFor(spec.keptFixtures);
}

const PERCENT = 100;
const PERCENT_DECIMALS = 10;

function round1(value: number): number {
  return Math.round(value * PERCENT_DECIMALS) / PERCENT_DECIMALS;
}

/**
 * The spec as seen from image 1. Fixture positions and the width in metres
 * are given relative to the region, but image 1 is the region plus a margin
 * (clamped at the photo border), so they are remapped to the whole image.
 * `region` is the region's rectangle inside the crop.
 */
export function framedForCrop(
  spec: CaseSpec,
  region: Pick<PixelRect, "left" | "width">,
  crop: Pick<PixelRect, "width">,
): CaseSpec {
  const widthInCrop = (regionPercent: number): number =>
    ((regionPercent / PERCENT) * region.width) / crop.width;
  return {
    ...spec,
    regionWidthMeters:
      spec.regionWidthMeters === undefined
        ? undefined
        : round1((spec.regionWidthMeters * crop.width) / region.width),
    fixtures: spec.fixtures.map((fixture) => ({
      ...fixture,
      xPercent: round1(
        (region.left / crop.width + widthInCrop(fixture.xPercent)) * PERCENT,
      ),
      widthPercent: round1(widthInCrop(fixture.widthPercent) * PERCENT),
    })),
  };
}

function fixtureLine(fixture: FixtureSpec): string {
  const place =
    fixture.depth === "wall"
      ? "against the wall"
      : "standing in front, in the room";
  const origin =
    fixture.origin === "detected" ? "already in the photo" : "new, to be added";
  return `- Fixture ${String(fixture.number)}: ${FIXTURE_NAMES[fixture.type]}, left edge ${String(fixture.xPercent)} % from the left of the image, ${String(fixture.widthPercent)} % of the image width, ${place}, ${origin}.`;
}

function placementLine(spec: CaseSpec, placement: PlacementSpec): string {
  const product = spec.products[placement.productIndex];
  const imageNumber =
    FIRST_PRODUCT_IMAGE +
    referencedProducts(spec).indexOf(placement.productIndex);
  const name = product?.name ?? "unknown product";
  return `- On fixture ${String(placement.fixture)}: "${name}" as shown in image ${String(imageNumber)}, ${DISPLAY_WORDS[placement.display]}, quantity ${String(placement.quantity)}.`;
}

export type RenderPromptOptions = {
  /**
   * False with `--skip-clear`: image 1 is the original crop and may still hold
   * merchandise and fixtures, which the arrangement then has to replace.
   */
  readonly areaCleared?: boolean;
};

export function buildProbeRenderPrompt(
  spec: CaseSpec,
  options: RenderPromptOptions = {},
): string {
  const areaCleared = options.areaCleared ?? true;
  const productImages = referencedProducts(spec);
  const lastProductImage = FIRST_PRODUCT_IMAGE + productImages.length - 1;
  const productRange =
    productImages.length === 0
      ? "There are no product photos."
      : productImages.length === 1
        ? `Image ${String(FIRST_PRODUCT_IMAGE)} is the product photo.`
        : `Images ${String(FIRST_PRODUCT_IMAGE)} to ${String(lastProductImage)} are the product photos.`;
  const scale =
    spec.regionWidthMeters === undefined
      ? undefined
      : `Image 1 is about ${String(spec.regionWidthMeters)} metres wide; scale all fixtures and products accordingly.`;
  return [
    areaCleared
      ? "Image 1 shows an empty area of a shop wall."
      : "Image 1 shows an area of a shop wall. It may still hold merchandise and fixtures.",
    "Image 2 shows the same area with a numbered sketch of the fixtures and where they stand.",
    productRange,
    areaCleared
      ? "Render the arrangement from image 2 photorealistically into image 1. Keep the architecture, camera perspective and everything already visible in image 1. Do not show any sketch lines or numbers in the result."
      : "Render the arrangement from image 2 photorealistically into image 1. Replace any merchandise and fixtures that are not part of that arrangement, and show the wall, floor and shadows behind what is removed. Keep the architecture, camera perspective and lighting of image 1. Do not show any sketch lines or numbers in the result.",
    ...(scale === undefined ? [] : [scale]),
    "Fixtures:",
    ...spec.fixtures.map(fixtureLine),
    "Products:",
    ...spec.placements.map((placement) => placementLine(spec, placement)),
    `Light: ${describeLight(spec.light)}.`,
    "Do not add people, extra fixtures or extra products. Do not add any text. Do not change the colours or patterns of the products.",
  ].join("\n");
}
