import type { Arrangement, Light } from "@vm-planner/wall";
import { MAX_MARKETING_PROMPT_CHARS } from "../higgsfield/models.ts";
import { describeLight } from "../probe/prompts.ts";
import {
  FIRST_PRODUCT_IMAGE,
  MANNEQUIN_WORDS,
  REST_LINE,
  arrangementSection,
  emptyLine,
  finishOf,
  fitFixtures,
  furnitureLine,
  isParcel,
  oneLine,
  type PromptBrand,
} from "./render-arrangement.ts";

const KEEP_RULES =
  "Do not remove anything visible in image 1. Do not add people. Do not add any text. Do not change the colours or patterns of the products.";
const COLOUR_RULE =
  "Keep each product's colour as its photo line names it and as in its photo; a white product stays clean white, not grey.";
const FINISH_RULE =
  "New furniture that image 2 draws in a colour is meant in that colour and material, as the list above names it.";
const NOTHING_EXTRA_LISTED =
  "Add no garment and no furniture that image 2 and the list above do not show: no further garment, no additional copy or additional folded stack of a listed garment, and no furniture beyond the fixtures listed above, not even to fill an empty rail, shelf or table. A fixture without a listed piece carries no garments.";
const NO_EXTRAS_LISTED =
  "A mannequin wears only the pieces its own line lists: no shoes, bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product listed on another fixture. The rest (feet, neck, chest) stays the bare plain figure.";
const NO_EXTRAS_SKETCH =
  "A mannequin wears only the pieces image 2 shows on it: no shoes, bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product image 2 shows on another fixture. The rest (feet, neck, chest) stays the bare plain figure.";
/**
 * The ban on a mannequin's extras where the brand names its shoes: they are allowed, the rest of
 * the ban stands, and the brand's mannequin is no longer "the bare plain figure".
 */
const NO_EXTRAS_LISTED_SHOES =
  "A mannequin wears only the pieces its own line lists and the shoes named there: no bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product listed on another fixture.";
const noExtrasSketchShoes = (shoes: string): string =>
  `A mannequin wears only the pieces image 2 shows on it and, on its feet, ${shoes}: no bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product image 2 shows on another fixture.`;
/** Said after the collage line when a new mannequin has the brand's own look. */
const OWN_MANNEQUIN_LINE =
  "Image 2 draws each new mannequin as a plain grey figure; render it as its own line describes it.";
const PHOTO_FURNITURE_LINE =
  "Image 1 shows an area of a shop wall without merchandise; the furniture in it stays as it is.";
const EMPTY_AREA_LINE = "Image 1 shows an empty area of a shop wall.";
const SETUP_LIST_HEADER =
  "The furniture of the area, from left to right (image 2 shows where each piece stands):";
const NOTHING_EXTRA_SKETCH =
  "Add no garment and no furniture that image 2 does not show: no further garment, no additional copy or additional folded stack of a garment, and no furniture beyond what image 2 shows (no additional mannequin, rail, shelf, table or other fixture), not even to fill an empty rail, shelf or table. A fixture that carries no garment in image 2 carries none in the result.";

/** The colour names of the spec's products by product name, as the prompt reads them. */
export function colourNames(
  products:
    readonly { name: string; look?: string; colorName?: string }[] | undefined,
): ReadonlyMap<string, string> {
  return new Map(
    (products ?? []).flatMap(({ name, colorName }) =>
      colorName === undefined ? [] : [[oneLine(name), oneLine(colorName)]],
    ),
  );
}

const CORRECTIONS_LINE =
  "An earlier render of this arrangement had these faults. Do not repeat them:";

/** The ban's own words minus its capital, after the planner's exemption. */
const EXCEPT_NOTE = "Except for what the planner's note asks for, ";
const exceptNote = (ban: string): string =>
  `${EXCEPT_NOTE}${ban.charAt(0).toLowerCase()}${ban.slice(1)}`;

const SETUP_AREA_LINE = "Image 1 shows an area of a shop wall.";
const SETUP_PHOTO_FURNITURE_LINE =
  "Image 1 shows an area of a shop wall; the furniture in it stays as it is.";
const setupDrawnLine = (figure: string): string =>
  `Image 2 shows the same area with new furniture drawn in plainly (${figure}); the drawing fixes place and size, not the finish.`;
const SETUP_RENDER_LINE =
  "Render only this new furniture photorealistically into image 1, at exactly the place and size image 2 shows: real materials, correct perspective, contact with the floor, light and shadows. Keep the architecture, the camera perspective and everything already visible in image 1 exactly as it is.";
const SETUP_CLOSING =
  "The furniture stays empty: no garments, no folded goods, no products and no decoration on it or anywhere else; a mannequin is bare; empty rails, rods, shelves and tables in image 1 stay empty. Add no furniture that image 2 does not show. Do not show drawn lines or grey placeholder figures. Do not remove anything visible in image 1. Do not add people. Do not add any text.";

/**
 * The prompt of a setup render: furniture drawn in image 2 is rendered into image 1 and stays
 * empty. With an arrangement it lists every fixture of the area (the furniture of the photo and
 * the new pieces, every line ending in "stays empty") and counts them; without one it lists
 * nothing. The light and the note follow, and a note exempts itself from the closing ban.
 */
function buildSetupPrompt(
  light: Light,
  text: string,
  arrangement: Arrangement,
  brand?: PromptBrand,
): string {
  const rest = [
    SETUP_RENDER_LINE,
    `Light: ${describeLight(light)}.`,
    ...(text === "" ? [] : [`Note from the planner: ${text}`]),
    text === "" ? SETUP_CLOSING : exceptNote(SETUP_CLOSING),
  ];
  if (arrangement.length === 0) {
    return [
      SETUP_AREA_LINE,
      setupDrawnLine("a mannequin as a plain grey figure"),
      ...rest,
    ].join("\n");
  }
  const area = arrangement.map((fixture) => ({ ...fixture, pieces: [] }));
  const figure = area.some(
    (fixture) => fixture.type === "mannequin" && fixture.origin === "added",
  )
    ? `${MANNEQUIN_WORDS}, as a plain grey figure`
    : "a mannequin as a plain grey figure";
  const first = area.some((fixture) => fixture.origin === "detected")
    ? SETUP_PHOTO_FURNITURE_LINE
    : SETUP_AREA_LINE;
  const build = (shown: Arrangement): readonly string[] => [
    first,
    setupDrawnLine(figure),
    SETUP_LIST_HEADER,
    ...shown.map((fixture, index) =>
      emptyLine(fixture, index + 1, false, brand?.standards),
    ),
    ...furnitureLine(area),
    ...(shown.some((fixture) => finishOf(fixture) !== undefined)
      ? [FINISH_RULE]
      : []),
  ];
  const room = MAX_MARKETING_PROMPT_CHARS - rest.join("\n").length;
  return [...build(fitFixtures(area, build, room)), ...rest].join("\n");
}

/**
 * The render prompt for the wall configurator, after the probe's
 * `buildProbeRenderPrompt`. The arrangement is in image 2 (a rough collage that
 * fixes place and size, not the finish) and, when the page
 * sends it, also in words after the product photos: a model that only sees
 * the sketch hangs pieces on a table instead of the rail already in image 1,
 * dresses two mannequins instead of one, and turns folded pieces into bags.
 * Without an arrangement (absent or empty) the prompt names only the product
 * photos (in the order of the `ref` parts), the light and the note, and the
 * sketch may hold anything. With one, the list names every fixture of the area: the furniture of
 * image 1 (the first line then says that it stays as it is, with goods on it or not) and the new
 * pieces; a fixture without a piece stays empty, and a line after the list counts the furniture
 * per kind when a fixture was added. The head and the tail speak of parcels and of a grey figure
 * only when the arrangement has them, the head names furniture drawn in plainly only when a
 * fixture was added (a detected one is in image 1), and a count of the pieces closes the section.
 * Both end by forbidding garments and furniture that image 2 (and the list) does not show; when
 * the length cap shortened the list, the final line speaks of image 2 alone, as the list no
 * longer says it all. A new rail, table or
 * shelf with a finish is named in it ("in brushed brass") and one sentence says that furniture
 * drawn in a colour is meant in that colour and material; without a finish the prompt has neither.
 * `corrections` (the fixes of an earlier render's check) follow the planner's
 * note as a list of faults not to repeat; they are part of the tail, so the
 * arrangement's room shrinks by them.
 * A note exempts itself from the closing ban ("Except for what the planner's note asks
 * for, add no garment ..."). With `setup` the prompt is the setup prompt instead: furniture only,
 * no garments (the refs and the corrections are ignored; the arrangement lists the furniture).
 * `colours` (colour name by product name) puts ", colour Kreideweiss" after a product photo's name
 * and adds one sentence that keeps each product's colour, white staying white.
 * When a mannequin may be in the result (always without an arrangement) the closing ban adds that it
 * wears only the pieces its own line lists: no shoes, accessories, extra layer or product listed on
 * another fixture, the rest of the figure staying bare; the line of every dressed mannequin says
 * the same in short while the full lines fit the cap (`render-arrangement.ts`). A note exempts
 * itself from that sentence too.
 * `brand` (the collection a request names) brings the brand's standards: its own mannequin, the
 * shoes a dressed mannequin wears, and how trousers hang on a rail. Each part changes the words
 * only when it is present; without `brand`, or for a brand without standards, the prompt is the
 * plain one, character for character.
 */
export function buildWallRenderPrompt(
  refs: readonly string[],
  light: Light,
  note: string | undefined,
  arrangement: Arrangement = [],
  corrections: readonly string[] = [],
  setup = false,
  colours: ReadonlyMap<string, string> = new Map(),
  brand?: PromptBrand,
): string {
  const products = refs.map((name, index) => {
    const colour = colours.get(oneLine(name));
    return `- Image ${String(FIRST_PRODUCT_IMAGE + index)}: product photo of "${oneLine(name)}"${colour === undefined ? "" : `, colour ${colour}`}.`;
  });
  const coloured = refs.some((name) => colours.has(oneLine(name)));
  const text = note === undefined ? "" : oneLine(note);
  if (setup) {
    return buildSetupPrompt(light, text, arrangement, brand);
  }
  const listed = arrangement.length > 0;
  // A detected fixture is furniture of image 1, with goods on it or not.
  const photoFurniture = arrangement.some(
    (fixture) => fixture.origin === "detected",
  );
  // Image 2 always shows every fixture, also those the length cap drops from the list.
  const parcels =
    !listed || arrangement.some((fixture) => fixture.pieces.some(isParcel));
  // Detected fixtures are in image 1; only an added one is drawn in plainly.
  const anyAdded =
    !listed || arrangement.some((fixture) => fixture.origin === "added");
  const newMannequin =
    !listed ||
    arrangement.some(
      (fixture) => fixture.type === "mannequin" && fixture.origin === "added",
    );
  // Only when a line of the list names a finish; the sentence points back to it.
  const finished = arrangement.some(
    (fixture) => finishOf(fixture) !== undefined,
  );
  // A mannequin, of the photo or new, may be dressed with more than is listed.
  const dressed =
    !listed || arrangement.some((fixture) => fixture.type === "mannequin");
  // The brand's own mannequin and shoes only mean something where lines describe them.
  const standards = listed ? brand?.standards : undefined;
  const shoes = standards?.mannequinShoes;
  const ownMannequin =
    standards?.mannequin !== undefined &&
    arrangement.some(
      (fixture) => fixture.type === "mannequin" && fixture.origin === "added",
    );
  const pasted = parcels
    ? "hanging pieces on a hook, folded pieces as flat parcels of their fabric"
    : "hanging pieces on a hook";
  const furniture = newMannequin
    ? "furniture that is not in image 1 is drawn in plainly (a mannequin as a plain grey figure)"
    : "furniture that is not in image 1 is drawn in plainly";
  const placeholders = newMannequin
    ? "drawn lines, flat cut-outs or grey placeholder figures"
    : "drawn lines or flat cut-outs";
  const head = [
    photoFurniture ? PHOTO_FURNITURE_LINE : EMPTY_AREA_LINE,
    `Image 2 shows the same area as a rough collage of the arrangement: the products are pasted in as their product photos where they belong (${pasted})${anyAdded ? `, and ${furniture}` : ""}. The collage fixes place and size; it is not the finish.`,
    ...(ownMannequin ? [OWN_MANNEQUIN_LINE] : []),
    refs.length === 0
      ? "There are no product photos."
      : "The product photos follow:",
    ...products,
  ];
  const tail = (nothingExtra: string, noExtras: string): readonly string[] => [
    `Render the arrangement from image 2 photorealistically into image 1: real garments with natural drape, real furniture, correct perspective, light and shadows. Keep the architecture, camera perspective and everything already visible in image 1. Keep every piece and every new fixture where image 2 shows it and at that size. Do not show any ${placeholders} in the result.`,
    ...(finished ? [FINISH_RULE] : []),
    ...(coloured ? [COLOUR_RULE] : []),
    `Light: ${describeLight(light)}.`,
    ...(text === "" ? [] : [`Note from the planner: ${text}`]),
    ...(corrections.length === 0
      ? []
      : [
          CORRECTIONS_LINE,
          ...corrections.map((correction) => `- ${oneLine(correction)}`),
        ]),
    `${[nothingExtra, ...(dressed ? [noExtras] : [])]
      .map((ban) => (text === "" ? ban : exceptNote(ban)))
      .join(" ")} ${KEEP_RULES}`,
  ];
  // The final line depends on whether the list gets shortened, which depends on
  // the room left: reserve the longer one.
  const noExtrasListed =
    shoes === undefined ? NO_EXTRAS_LISTED : NO_EXTRAS_LISTED_SHOES;
  const noExtrasSketch =
    shoes === undefined ? NO_EXTRAS_SKETCH : noExtrasSketchShoes(shoes);
  const fixed = Math.max(
    [...head, ...tail(NOTHING_EXTRA_LISTED, noExtrasListed)].join("\n").length,
    [...head, ...tail(NOTHING_EXTRA_SKETCH, noExtrasSketch)].join("\n").length,
  );
  // The section's lines each cost their own length and a line break.
  const tightProducts = refs.map((name, index) => {
    const colour = colours.get(oneLine(name));
    return `- Image ${String(FIRST_PRODUCT_IMAGE + index)}: "${oneLine(name)}"${colour === undefined ? "" : `, colour ${colour}`}.`;
  });
  const tightHead = [
    ...head.slice(0, head.length - products.length),
    ...tightProducts,
  ];
  const leanFixed = Math.max(
    [...tightHead, ...tail(NOTHING_EXTRA_LISTED, noExtrasListed)].join("\n")
      .length,
    [...tightHead, ...tail(NOTHING_EXTRA_SKETCH, noExtrasSketch)].join("\n")
      .length,
  );
  const rooms = {
    legacy: MAX_MARKETING_PROMPT_CHARS - fixed,
    lean: MAX_MARKETING_PROMPT_CHARS - leanFixed,
  };
  const selectedSection = arrangementSection(arrangement, refs, rooms, brand);
  const isTight = ["tight", "tight-short", "bare", "partial"].includes(
    selectedSection.form,
  );
  const selectedHead = isTight ? tightHead : head;
  const complete = listed && !selectedSection.lines.includes(REST_LINE);
  return [
    ...selectedHead,
    ...selectedSection.lines,
    ...(complete
      ? tail(NOTHING_EXTRA_LISTED, noExtrasListed)
      : tail(NOTHING_EXTRA_SKETCH, noExtrasSketch)),
  ].join("\n");
}
