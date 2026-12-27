import {
  canFinish,
  isAccessory,
  type AccessoryCategory,
  type ArrangedFixture,
  type ArrangedPiece,
  type Arrangement,
  type BrandStandards,
  type Collection,
  type Finish,
} from "@vm-planner/wall";
import { DISPLAY_WORDS, FIXTURE_NAMES } from "../probe/prompts.ts";
import {
  tightFixtureLine,
  tightLegend,
  tightPartialCount,
} from "./render-tight.ts";

/**
 * The brand a request names: its standards, and its products, whose names tell the category of a
 * piece. Absent (no collection, or a brand without standards): the prompt is the plain one.
 */
export type PromptBrand = Pick<Collection, "standards" | "products">;

/** Reference slots before the product photos: the cleared crop, the sketch. */
export const FIRST_PRODUCT_IMAGE = 3;

export const HEADER =
  "The arrangement in words, fixtures from left to right (image 2 shows where each one stands):";
export const FOLDED_HINT =
  "Folded pieces are folded garments lying flat: clothing, not bags, boxes or accessories, unless the product itself is one.";
export const REST_LINE = "Follow image 2 for the remaining fixtures.";

export type ArrangementForm =
  "full" | "compact" | "tight" | "tight-short" | "bare" | "partial";
export type ArrangementSection = {
  readonly form: ArrangementForm;
  readonly lines: readonly string[];
};
export type ArrangementRooms = {
  readonly legacy: number;
  readonly lean: number;
};
export type CompressedForm = Extract<
  ArrangementForm,
  "tight" | "tight-short" | "bare" | "partial"
>;
export const COMPRESSED_FORMS: Readonly<
  Record<
    CompressedForm,
    {
      readonly displayWords: boolean;
      readonly countLine: "complete" | "short" | "none" | "partial";
    }
  >
> = {
  tight: { displayWords: true, countLine: "complete" },
  "tight-short": { displayWords: true, countLine: "short" },
  bare: { displayWords: false, countLine: "none" },
  partial: { displayWords: false, countLine: "partial" },
};

/** Free text goes into one line of the prompt: line breaks and runs of blanks become one space. */
export const oneLine = (text: string): string =>
  text.replace(/\s+/g, " ").trim();

const isFolded = (piece: ArrangedPiece): boolean =>
  piece.display === "folded_single" || piece.display === "folded_stack";

/** What the collage pastes in as a flat parcel of the fabric: folded pieces, and pieces laid out flat. */
export const isParcel = (piece: ArrangedPiece): boolean =>
  isFolded(piece) || piece.display === "flat";

export const pieceCount = (pieces: readonly ArrangedPiece[]): number =>
  pieces.reduce((sum, piece) => sum + piece.quantity, 0);

export const countWords = (count: number): string =>
  `${String(count)} ${count === 1 ? "piece" : "pieces"}`;

/** The product's name, and its image number when its photo is among the refs, else a note that there is none. */
function named(product: string, refs: readonly string[]): string {
  const name = oneLine(product);
  const index = refs.findIndex((ref) => oneLine(ref) === name);
  return index < 0
    ? `"${name}" (no product photo)`
    : `"${name}" (as in image ${String(FIRST_PRODUCT_IMAGE + index)})`;
}

/** A piece, and how many identical stacks it stands for (always 1 unless it is a folded stack). */
type Entry = { readonly piece: ArrangedPiece; readonly stacks: number };

const isSameStack = (a: ArrangedPiece, b: ArrangedPiece): boolean =>
  a.product === b.product && a.quantity === b.quantity;

/**
 * The same product shown the same way is one entry with the summed quantity, in first-seen order.
 * Folded stacks are not summed: each slot is its own stack, so only equal stacks are counted together.
 * Nor are hanging_front pieces: each is a section of its own with its own front piece, and the
 * words of a group count on that.
 */
export function grouped(pieces: readonly ArrangedPiece[]): readonly Entry[] {
  return pieces.reduce<readonly Entry[]>((groups, piece) => {
    const stack = piece.display === "folded_stack";
    const same = groups.find(
      (group) =>
        piece.display !== "hanging_front" &&
        group.piece.display === piece.display &&
        (stack
          ? isSameStack(group.piece, piece)
          : group.piece.product === piece.product),
    );
    if (same === undefined) {
      return [...groups, { piece, stacks: 1 }];
    }
    return groups.map((group) =>
      group !== same
        ? group
        : stack
          ? { ...group, stacks: group.stacks + 1 }
          : {
              ...group,
              piece: {
                ...group.piece,
                quantity: group.piece.quantity + piece.quantity,
              },
            },
    );
  }, []);
}

function itemText({ piece, stacks }: Entry, refs: readonly string[]): string {
  const subject = named(piece.product, refs);
  const quantity = String(piece.quantity);
  if (piece.display !== "folded_stack") {
    return `${quantity} x ${subject}`;
  }
  return stacks === 1
    ? `one stack of ${quantity} ${subject}`
    : `${String(stacks)} stacks of ${quantity} ${subject}`;
}

/** Whether the piece is a pair of trousers on a rail and the brand says how those hang. */
export function hangsAsTrousers(
  piece: ArrangedPiece,
  brand?: PromptBrand,
): boolean {
  if (brand?.standards?.trousersHanging === undefined) {
    return false;
  }
  if (piece.display !== "hanging_front" && piece.display !== "hanging_side") {
    return false;
  }
  const name = oneLine(piece.product);
  return brand.products.some(
    (product) =>
      product.category === "trousers" && oneLine(product.name) === name,
  );
}

/** Said after a folded-trousers standard: the photo and the collage show a different length. */
export const FOLDED_TROUSERS_NOTE = "unlike its photo";

/**
 * Said right after each item of folded trousers in the compressed forms, which list them in the
 * segment of the pieces beside them ("turned sideways to the viewer"): the full standard stands
 * once, in the legend, away from the line. It also names the trousers there, so the legend does not.
 */
export const FOLDED_TROUSERS_TAG = "folded";

/**
 * The standard of trousers on a rail as the prompt says it, after «each». For a brand that folds
 * them, the note that their photo shows another length follows, in every form.
 */
export function trousersClause(standards: BrandStandards): string {
  const hanging = standards.trousersHanging ?? "";
  return standards.trousersFolded === true
    ? `${hanging} (${FOLDED_TROUSERS_NOTE})`
    : hanging;
}

/** The words of a hanging piece that name its hangers: what a brand's own hangers replace. */
const HANGING_WORDS = "hanging on hangers";

/**
 * The words of a hanging_front group of two or more: the sketch draws the first piece facing the
 * viewer and the others side-on, so a plain "facing the viewer" would turn all of them. As short
 * as it is because the prompt of a brand with both rails full has a few characters to spare.
 * Where one segment lists several sections, each has its own first piece.
 */
const FRONT_GROUP_WORDS: Readonly<Record<"one" | "each", string>> = {
  one: "hanging on hangers, 1st front, rest side-on",
  each: "hanging on hangers, 1st of each front, rest side-on",
};

/**
 * How a piece is shown, in the words of the prompt. Where the brand names its hangers, the words
 * for a hanging piece carry them ("on slim black hangers, facing the viewer"), so that no form
 * that says how the pieces hang can leave them out. `group` is set where a hanging_front entry
 * holds two or more pieces (`frontGroup`): only the first of each faces the viewer.
 */
export function displayWords(
  display: ArrangedPiece["display"],
  standards?: BrandStandards,
  group?: FrontGroup,
): string {
  const words =
    group !== undefined && display === "hanging_front"
      ? FRONT_GROUP_WORDS[group]
      : DISPLAY_WORDS[display];
  return standards?.hangers === undefined
    ? words
    : words.replace(HANGING_WORDS, `on ${standards.hangers}`);
}

/** How the first piece of a hanging_front group is said: of the one entry, or of each of several. */
export type FrontGroup = "one" | "each";

/** Whether the entries of one segment show a group of two or more pieces, and of how many sections. */
export const frontGroup = (
  entries: readonly Entry[],
): FrontGroup | undefined =>
  entries.some(({ piece }) => piece.quantity >= 2)
    ? entries.length === 1
      ? "one"
      : "each"
    : undefined;

/**
 * The sentence on the hangers of the brand's rails, as a list of none or one line: none when the
 * brand names no hangers or no shown rail carries a piece. The forms that give no display words
 * (bare) have no other place for the hangers, so it stands once there; it is the first thing such
 * a section gives up: the form is tried with it, then without, before a shorter one.
 */
export function hangersSentence(
  shown: Arrangement,
  brand?: PromptBrand,
): readonly string[] {
  const hangers = brand?.standards?.hangers;
  return hangers !== undefined &&
    shown.some((fixture) => fixture.type === "rail" && hasPieces(fixture))
    ? [`All rail pieces hang on ${hangers}.`]
    : [];
}

/** How a piece that stands on its table or shelf is shown, by what it is and in its colour. */
const STANDING_WORDS: Readonly<
  Record<AccessoryCategory, (colour: string) => string>
> = {
  bag: (colour) => `a ${colour} bag standing upright, front facing`,
  shoes: (colour) =>
    `a pair of ${colour} shoes side by side, toes towards the viewer`,
  belt: (colour) => `a ${colour} belt rolled up, its buckle on top`,
};

/**
 * The words for a piece that stands: by the category and colour of the brand's product of that
 * name, or the plain `DISPLAY_WORDS.standing` where the brand does not have it.
 */
function standingWords(piece: ArrangedPiece, brand?: PromptBrand): string {
  const name = oneLine(piece.product);
  const product = brand?.products.find(
    (candidate) => oneLine(candidate.name) === name,
  );
  return isAccessory(product?.category)
    ? STANDING_WORDS[product.category](oneLine(product.colorName))
    : DISPLAY_WORDS.standing;
}

/**
 * One segment per way of showing, so the words for it are said once: "<items>, <display>". Where
 * the brand says how its trousers hang, a pair on a rail is a segment of its own and ends
 * ", each <trousersHanging>". A piece that stands is a segment per product: the words name what
 * it is and its colour.
 */
export function displayed(
  pieces: readonly ArrangedPiece[],
  refs: readonly string[],
  brand?: PromptBrand,
): string {
  const groups = grouped(pieces);
  const keyOf = (group: Entry): string =>
    group.piece.display === "standing"
      ? `standing:${oneLine(group.piece.product)}`
      : `${group.piece.display}${hangsAsTrousers(group.piece, brand) ? ":trousers" : ""}`;
  return [...new Set(groups.map(keyOf))]
    .map((key) => {
      const members = groups.filter((group) => keyOf(group) === key);
      const display = members[0]?.piece.display;
      if (display === undefined) {
        return "";
      }
      const words =
        display === "standing" && members[0] !== undefined
          ? standingWords(members[0].piece, brand)
          : displayWords(display, brand?.standards, frontGroup(members));
      const text = `${members.map((group) => itemText(group, refs)).join(" and ")}, ${words}`;
      const standards = brand?.standards;
      return key.endsWith(":trousers") &&
        standards?.trousersHanging !== undefined
        ? `${text}, each ${trousersClause(standards)}`
        : text;
    })
    .join("; ");
}

/** What a new mannequin is, in words both the stocking and the setup prompt use. */
export const MANNEQUIN_WORDS =
  "a full-body shop mannequin with head, arms and legs, on a base plate";
/** The line of a new mannequin: the brand's own one when it has one, else the plain figure. */
export const newMannequin = (standards?: BrandStandards): string =>
  `new mannequin (${standards?.mannequin ?? MANNEQUIN_WORDS}), not in image 1, standing where image 2 shows it`;
/** Said of a mannequin that is already in image 1: it does not move for goods behind it. */
export const MANNEQUIN_STAYS =
  "it stays exactly where it stands, also when it hides part of the pieces behind it; those pieces hang behind it, partly hidden";

/** Said in the line of every dressed mannequin, so each one is bound to its own pieces. */
const MANNEQUIN_ONLY =
  "it wears nothing else: no shoes (plain bare feet), nothing under a jacket or coat";
/** The same where the brand names the shoes: they come before it. */
const MANNEQUIN_ONLY_SHOES =
  "it wears nothing else: nothing under a jacket or coat";

/**
 * The end of a dressed mannequin's line: that it wears nothing else, and what it wears on its feet
 * where the brand says. `compact` leaves out what the tail says again, but keeps the shoes: the
 * tail refers to "the shoes named there".
 */
export function mannequinOnly(
  standards: BrandStandards | undefined,
  compact: boolean,
): string {
  const shoes = standards?.mannequinShoes;
  if (shoes === undefined) {
    return compact ? "" : `; ${MANNEQUIN_ONLY}`;
  }
  return compact
    ? `; on its feet ${shoes}`
    : `; on its feet ${shoes}; ${MANNEQUIN_ONLY_SHOES}`;
}

export const hasPieces = (fixture: ArrangedFixture): boolean =>
  fixture.pieces.length > 0;

/** The words the prompt uses for a finish. */
const FINISH_WORDS: Readonly<Record<Finish, string>> = {
  black: "matte black",
  white: "matte white",
  oak: "light oak wood",
  brass: "brushed brass",
  chrome: "polished chrome",
};

/** The finish a line names: only a new rail, table or shelf has one, as in the page's model. */
export function finishOf(fixture: ArrangedFixture): Finish | undefined {
  return canFinish(fixture) ? fixture.finish : undefined;
}

export function finishPhrase(fixture: ArrangedFixture): string {
  const finish = finishOf(fixture);
  return finish === undefined ? "" : ` in ${FINISH_WORDS[finish]}`;
}

function where(fixture: ArrangedFixture, standards?: BrandStandards): string {
  const name = FIXTURE_NAMES[fixture.type];
  if (fixture.origin === "detected") {
    const stays = fixture.type === "mannequin" ? `; ${MANNEQUIN_STAYS}` : "";
    return `${name} ALREADY VISIBLE in image 1 at this place (use it as it is: do not replace it, move it or leave it empty${stays})`;
  }
  return fixture.type === "mannequin"
    ? newMannequin(standards)
    : `new ${name}${finishPhrase(fixture)}, not in image 1, standing where image 2 shows it`;
}

/**
 * The line of a fixture without pieces: it is furniture that stays empty. A mannequin of the photo
 * also keeps its place when goods hang behind it, which only the stocking prompt says (`stocking`):
 * a setup render has no goods.
 */
export function emptyLine(
  fixture: ArrangedFixture,
  number: number,
  stocking = true,
  standards?: BrandStandards,
): string {
  const name = FIXTURE_NAMES[fixture.type];
  const at = String(number);
  if (fixture.origin === "detected") {
    const stays =
      fixture.type === "mannequin" && stocking ? `; ${MANNEQUIN_STAYS}` : "";
    return `${at}. ${name} ALREADY VISIBLE in image 1 at this place: it stays as it is and stays empty${stays}.`;
  }
  return fixture.type === "mannequin"
    ? `${at}. ${newMannequin(standards)}: it stays bare, without garments.`
    : `${at}. new ${name}${finishPhrase(fixture)}, not in image 1, standing where image 2 shows it: it stays empty.`;
}

/** How a mannequin's piece is worn: the upper body is "the top", the legs "the bottom", the head "its head". */
function worn(
  piece: ArrangedPiece,
  index: number,
  refs: readonly string[],
): string {
  const position = piece.position ?? (index === 0 ? "top" : "bottom");
  const name = named(piece.product, refs);
  return position === "head"
    ? `${name} on its head`
    : `${name} as the ${position}`;
}

export function mannequinWhat(
  pieces: readonly ArrangedPiece[],
  refs: readonly string[],
): string {
  const wearing = pieces.map((piece, index) => worn(piece, index, refs));
  const last = wearing.at(-1) ?? "";
  switch (pieces.length) {
    case 1:
      return `one mannequin wearing ${last}`;
    case 2:
      return `ONE single mannequin wearing both pieces together (${wearing.join(" and ")}), never two mannequins`;
    default:
      return `ONE single mannequin wearing all three pieces together (${wearing.slice(0, -1).join(", ")} and ${last}), never two mannequins`;
  }
}

/**
 * The line of a fixture. `compact` leaves out what the tail of the prompt says again: that a
 * dressed mannequin wears nothing else.
 */
function fixtureLine(
  fixture: ArrangedFixture,
  number: number,
  refs: readonly string[],
  compact = false,
  brand?: PromptBrand,
): string {
  if (!hasPieces(fixture)) {
    return emptyLine(fixture, number, true, brand?.standards);
  }
  const what =
    fixture.type === "mannequin"
      ? mannequinWhat(fixture.pieces, refs)
      : `${countWords(pieceCount(fixture.pieces))} on it: ${displayed(fixture.pieces, refs, brand)}`;
  const only =
    fixture.type === "mannequin"
      ? mannequinOnly(brand?.standards, compact)
      : "";
  return `${String(number)}. ${where(fixture, brand?.standards)}: ${what}${only}.`;
}

/** The characters a line adds to the prompt, with its line break. */
const cost = (line: string): number => line.length + 1;
const costOf = (lines: readonly string[]): number =>
  lines.reduce((sum, line) => sum + cost(line), 0);

type Count = { readonly name: string; readonly count: number };

/** Pieces per product over the given fixtures, in first-seen order. */
function productCounts(fixtures: Arrangement): readonly Count[] {
  return fixtures
    .flatMap((fixture) => fixture.pieces)
    .reduce<readonly Count[]>((counts, piece) => {
      const name = oneLine(piece.product);
      return counts.some((entry) => entry.name === name)
        ? counts.map((entry) =>
            entry.name === name
              ? { ...entry, count: entry.count + piece.quantity }
              : entry,
          )
        : [...counts, { name, count: piece.quantity }];
    }, []);
}

/**
 * How many pieces of each product the listed fixtures hold, so the model neither copies a listed
 * garment nor fills a fixture. When fixtures were dropped for length the counts speak only for
 * those listed: the rest is left to image 2.
 */
function totalLine(
  fixtures: Arrangement,
  complete: boolean,
): readonly string[] {
  const counts = productCounts(fixtures);
  if (counts.length === 0) {
    return [];
  }
  const total = counts.reduce((sum, entry) => sum + entry.count, 0);
  const items = counts
    .map((entry) => `${String(entry.count)} x "${entry.name}"`)
    .join(", ");
  return [
    complete
      ? `In total the arrangement has ${countWords(total)}: ${items}. Each product appears exactly that many times in total, only on the fixtures listed above, and nowhere else.`
      : `In total the fixtures listed above have ${countWords(total)}: ${items}. On these fixtures each product appears exactly that many times.`,
  ];
}

const countPhrase = (detected: number, added: number): string =>
  added === 0
    ? "(of image 1)"
    : detected === 0
      ? "(new)"
      : `(${String(detected)} of image 1 and ${String(added)} new)`;

/**
 * How much furniture the result has per kind, in order of first appearance, and that the furniture
 * of image 1 stays. Only when a fixture was added; else no line.
 */
export function furnitureLine(fixtures: Arrangement): readonly string[] {
  if (!fixtures.some((fixture) => fixture.origin === "added")) {
    return [];
  }
  const items = [...new Set(fixtures.map((fixture) => fixture.type))].map(
    (type) => {
      const own = fixtures.filter((fixture) => fixture.type === type);
      const detected = own.filter(
        (fixture) => fixture.origin === "detected",
      ).length;
      const name = FIXTURE_NAMES[type];
      return `${String(own.length)} ${name}${own.length === 1 ? "" : "s"} ${countPhrase(detected, own.length - detected)}`;
    },
  );
  return [
    `Furniture in the result: ${items.join(", ")}. The furniture of image 1 keeps its place, colour and material; each new piece is one more piece of furniture next to it or in front of it, never a replacement for it.`,
  ];
}

/**
 * The fixtures that fit: all of them when `build(all)` costs at most `budget`; else one by one
 * from the right: the unstocked fixtures of the photo first (the furniture line still names them),
 * then the stocked ones of the photo (image 1 shows them and the collage holds their goods), and
 * only when none of the photo is left the last fixture. An added fixture is in image 1 not at all
 * and in image 2 only as a grey drawing, so it needs its words most.
 */
export function fitFixtures(
  arrangement: Arrangement,
  build: (shown: Arrangement) => readonly string[],
  budget: number,
): Arrangement {
  let shown = arrangement;
  while (shown.length > 0 && costOf(build(shown)) > budget) {
    const unstocked = shown.findLastIndex(
      (fixture) => fixture.origin === "detected" && !hasPieces(fixture),
    );
    const detected = shown.findLastIndex(
      (fixture) => fixture.origin === "detected",
    );
    const at = [unstocked, detected, shown.length - 1].find(
      (index) => index >= 0,
    );
    shown = shown.filter((_, index) => index !== at);
  }
  return shown;
}

/**
 * The arrangement as prompt lines, every fixture of the area from left to right, at most `budget`
 * characters (line breaks included), ending with the count of the pieces listed. When the full
 * lines do not fit, the compact ones (a mannequin's line without the sentence the tail repeats)
 * are tried before any fixture is dropped. When not all fixtures fit, a line after the last one
 * that fits sends the model back to the sketch.
 */
export function arrangementLines(
  arrangement: Arrangement,
  refs: readonly string[],
  budget: number,
  brand?: PromptBrand,
): readonly string[] {
  return arrangementSection(arrangement, refs, budget, brand).lines;
}

/** Choose the least compressed section that fits its reserved room. */
export function arrangementSection(
  arrangement: Arrangement,
  refs: readonly string[],
  rooms: number | ArrangementRooms,
  brand?: PromptBrand,
): ArrangementSection {
  const legacyRoom = typeof rooms === "number" ? rooms : rooms.legacy;
  const leanRoom = typeof rooms === "number" ? rooms : rooms.lean;
  if (arrangement.length === 0) {
    return { form: "full", lines: [] };
  }
  const stocked = arrangement.filter(hasPieces).length;
  const buildWith =
    (compact: boolean) =>
    (shown: Arrangement): readonly string[] => [
      HEADER,
      ...shown.map((fixture, index) =>
        fixtureLine(fixture, index + 1, refs, compact, brand),
      ),
      ...furnitureLine(arrangement),
      ...(shown.some((fixture) => fixture.pieces.some(isFolded))
        ? [FOLDED_HINT]
        : []),
      ...(shown.length < arrangement.length ? [REST_LINE] : []),
      ...totalLine(shown, shown.filter(hasPieces).length === stocked),
    ];
  for (const [form, compact] of [
    ["full", false],
    ["compact", true],
  ] as const) {
    const lines = buildWith(compact)(arrangement);
    if (costOf(lines) <= legacyRoom) return { form, lines };
  }

  const buildTight = (
    shown: Arrangement,
    form: CompressedForm,
    hangers: boolean,
  ): readonly string[] => {
    const config = COMPRESSED_FORMS[form];
    const firstNewMannequin = shown.findIndex(
      (fixture) => fixture.type === "mannequin" && fixture.origin === "added",
    );
    const lines = [
      HEADER,
      ...tightLegend(shown, refs, brand, hangers, config.displayWords),
      ...shown.map((fixture, index) =>
        tightFixtureLine(fixture, index, firstNewMannequin, refs, brand, form),
      ),
      ...furnitureLine(arrangement),
      ...(shown.some((fixture) => fixture.pieces.some(isFolded))
        ? [FOLDED_HINT]
        : []),
    ];
    if (config.countLine === "complete") lines.push(...totalLine(shown, true));
    if (config.countLine === "short")
      lines.push(
        `In total the arrangement has ${countWords(shown.flatMap((f) => f.pieces).reduce((sum, p) => sum + p.quantity, 0))}; each product appears only where the list above puts it, in exactly the number given there.`,
      );
    if (config.countLine === "partial")
      lines.push(REST_LINE, ...tightPartialCount(arrangement, shown));
    return lines;
  };
  for (const form of ["tight", "tight-short", "bare"] as const) {
    // Only the form without display words has the hangers' sentence to give up.
    for (const hangers of COMPRESSED_FORMS[form].displayWords
      ? [false]
      : [true, false]) {
      const lines = buildTight(arrangement, form, hangers);
      if (costOf(lines) <= leanRoom) return { form, lines };
    }
  }
  // Fixtures win over the hangers' sentence once a fixture would have to go.
  const partial = fitFixtures(
    arrangement,
    (shown) => buildTight(shown, "partial", false),
    leanRoom,
  );
  return { form: "partial", lines: buildTight(partial, "partial", false) };
}
