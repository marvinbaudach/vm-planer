import type {
  ArrangedFixture,
  ArrangedPiece,
  Arrangement,
} from "@vm-planner/wall";
import { FIXTURE_NAMES } from "../probe/prompts.ts";
import {
  COMPRESSED_FORMS,
  FOLDED_TROUSERS_TAG,
  finishPhrase,
  emptyLine,
  grouped,
  frontGroup,
  hangersSentence,
  hangsAsTrousers,
  hasPieces,
  mannequinOnly,
  newMannequin,
  oneLine,
  pieceCount,
  countWords,
  displayWords,
  trousersClause,
  MANNEQUIN_STAYS,
  type CompressedForm,
  type PromptBrand,
} from "./render-arrangement.ts";

const leanName = (product: string, refs: readonly string[]): string => {
  const index = refs.findIndex((ref) => oneLine(ref) === oneLine(product));
  return index < 0
    ? `"${oneLine(product)}" (no product photo)`
    : `"${oneLine(product)}"`;
};

/** The mark after a pair of trousers a brand folds over the bar: its line shares a segment with other pieces. */
const foldedTag = (piece: ArrangedPiece, brand?: PromptBrand): string =>
  hangsAsTrousers(piece, brand) && brand?.standards?.trousersFolded === true
    ? ` (${FOLDED_TROUSERS_TAG})`
    : "";

function tightDisplayed(
  pieces: readonly ArrangedPiece[],
  refs: readonly string[],
  form: CompressedForm,
  brand?: PromptBrand,
): string {
  const entries = grouped(pieces);
  const displays = [...new Set(entries.map(({ piece }) => piece.display))];
  return displays
    .map((display) => {
      const shown = entries.filter(({ piece }) => piece.display === display);
      const items = shown.map(({ piece, stacks }) =>
        display === "folded_stack"
          ? `${String(stacks)} stack${stacks === 1 ? "" : "s"} of ${String(piece.quantity)} ${leanName(piece.product, refs)}`
          : `${String(piece.quantity)} x ${leanName(piece.product, refs)}${foldedTag(piece, brand)}`,
      );
      const segment = items.join(" and ");
      return COMPRESSED_FORMS[form].displayWords && display !== "folded_stack"
        ? `${segment}, ${displayWords(display, brand?.standards, frontGroup(shown))}`
        : segment;
    })
    .join("; ");
}

function leanMannequinWhat(
  pieces: readonly ArrangedPiece[],
  refs: readonly string[],
): string {
  const wearing = pieces.map((piece, index) => {
    const position = piece.position ?? (index === 0 ? "top" : "bottom");
    const name = leanName(piece.product, refs);
    return position === "head"
      ? `${name} on its head`
      : `${name} as the ${position}`;
  });
  const last = wearing.at(-1) ?? "";
  if (pieces.length === 1) return `one mannequin wearing ${last}`;
  if (pieces.length === 2) {
    return `ONE single mannequin wearing both pieces together (${wearing.join(" and ")}), never two mannequins`;
  }
  return `ONE single mannequin wearing all three pieces together (${wearing.slice(0, -1).join(", ")} and ${last}), never two mannequins`;
}

export function tightFixtureLine(
  fixture: ArrangedFixture,
  index: number,
  firstNewMannequin: number,
  refs: readonly string[],
  brand: PromptBrand | undefined,
  form: CompressedForm,
): string {
  const n = String(index + 1);
  const name = FIXTURE_NAMES[fixture.type];
  if (fixture.origin === "detected") {
    if (!hasPieces(fixture)) return `${n}. ${name} of image 1: it stays empty.`;
    const suffix = fixture.type === "mannequin" ? `; ${MANNEQUIN_STAYS}` : "";
    const where = `${name} of image 1${suffix}`;
    const what =
      fixture.type === "mannequin"
        ? leanMannequinWhat(fixture.pieces, refs)
        : `${countWords(pieceCount(fixture.pieces))} on it: ${tightDisplayed(fixture.pieces, refs, form, brand)}`;
    return `${n}. ${where}: ${what}.`;
  }
  if (!hasPieces(fixture)) {
    return emptyLine(fixture, index + 1, true, brand?.standards);
  }
  if (fixture.type === "mannequin") {
    const where =
      index === firstNewMannequin
        ? newMannequin(brand?.standards)
        : `new mannequin (as the one in line ${String(firstNewMannequin + 1)}), not in image 1, standing where image 2 shows it`;
    const what = leanMannequinWhat(fixture.pieces, refs);
    return `${n}. ${where}: ${what}${mannequinOnly(brand?.standards, true)}.`;
  }
  const where = `new ${name}${finishPhrase(fixture)}, not in image 1, standing where image 2 shows it`;
  return `${n}. ${where}: ${countWords(pieceCount(fixture.pieces))} on it: ${tightDisplayed(fixture.pieces, refs, form, brand)}.`;
}

export function tightLegend(
  shown: Arrangement,
  refs: readonly string[],
  brand?: PromptBrand,
  hangers = true,
  wordsNameHangers = false,
): readonly string[] {
  const sentences: string[] = [];
  if (shown.some((fixture) => fixture.origin === "detected"))
    sentences.push(
      'A fixture "of image 1" is ALREADY VISIBLE there: use it as it is, do not replace or move it, and do not leave it empty when its line lists pieces.',
    );
  if (
    shown.some((fixture) =>
      fixture.pieces.some((piece) =>
        refs.some((ref) => oneLine(ref) === oneLine(piece.product)),
      ),
    )
  )
    sentences.push("Each product is the one its photo line shows.");
  const trousers = [
    ...new Set(
      shown.flatMap((fixture) =>
        fixture.type === "rail"
          ? fixture.pieces
              .filter((piece) => hangsAsTrousers(piece, brand))
              .map((piece) => `"${oneLine(piece.product)}"`)
          : [],
      ),
    ),
  ];
  const standards = brand?.standards;
  const trousersNamed =
    trousers.length > 0 && Boolean(standards?.trousersHanging);
  if (trousersNamed && standards)
    sentences.push(
      `Trousers hanging on a rail${standards.trousersFolded === true ? "" : ` (${trousers.join(", ")})`} are each ${trousersClause(standards)}.`,
    );
  // Without display words and without a trousers' standard, nothing else names the hangers.
  if (hangers || (!wordsNameHangers && !trousersNamed))
    sentences.push(...hangersSentence(shown, brand));
  return sentences.length ? [sentences.join(" ")] : [];
}

export function tightPartialCount(
  all: Arrangement,
  shown: Arrangement,
): readonly string[] {
  const total = all
    .flatMap((fixture) => fixture.pieces)
    .reduce((sum, piece) => sum + piece.quantity, 0);
  const listedCount = shown
    .flatMap((fixture) => fixture.pieces)
    .reduce((sum, piece) => sum + piece.quantity, 0);
  return total
    ? [
        `In total the arrangement has ${countWords(total)}: the fixtures listed above carry ${String(listedCount)} of them and the remaining fixtures the others, as image 2 shows them.`,
      ]
    : [];
}
