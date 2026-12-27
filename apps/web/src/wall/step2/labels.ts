import {
  MANNEQUIN_HEAD_SLOT,
  MAX_STACK,
  MIN_STACK,
  productText,
  reasonFor,
} from "@vm-planner/wall";
import type {
  Display,
  Fixture,
  Placement,
  Product,
  Project,
  SlotRefusal,
} from "@vm-planner/wall";
import { fixtureTypeName } from "../fixture-names.ts";
import { currentLang } from "../lang.ts";
import type { Notice } from "../store-types.ts";
import { isUndressed } from "./dressing.ts";

/** How many places a notice counts: "1 Platz", "3 Plätze". */
const placesDe = (count: number): string =>
  count === 1 ? "1 Platz" : `${String(count)} Plätze`;
const placesEn = (count: number): string =>
  count === 1 ? "1 position" : `${String(count)} positions`;

const de = {
  displays: {
    hanging_front: "Hängend frontal",
    hanging_side: "Hängend seitlich",
    folded_single: "Gefaltet einzeln",
    folded_stack: "Gefaltet gestapelt",
    flat: "Liegend ausgebreitet",
    worn: "Angezogen",
    standing: "Einzeln",
  } satisfies Record<Display, string>,
  /** The mannequin's three slots, in slot order: top, bottom, head. */
  mannequinSlots: ["Oberteil", "Unterteil", "Kopf"] as readonly string[],
  undressed: "unbekleidet",
  rail: (n: number) => `Abschnitt ${String(n)}`,
  shelf: (level: number, position: number) =>
    `Boden ${String(level)}, Platz ${String(position)}`,
  position: (n: number) => `Platz ${String(n)}`,
  empty: "leer",
  dressDetail: "Antippen, dann ein Teil aus der Kollektion wählen",
  stillUndressed: (fixture: string) => `${fixture} · noch unbekleidet`,
  slotMissing: (fixture: string, slot: string) =>
    `${fixture} · ${slot} fehlt noch`,
  and: "und",
  /** What «für …» takes: the slot a refused piece was meant for. */
  refusedSlots: { bottomOnTop: "ein Oberteil", topOnBottom: "ein Unterteil" },
  hatOffHead: (name: string) => `${name} gehört auf den Kopf einer Puppe.`,
  headNotHat: "Auf den Kopf passt nur ein Hut oder eine Mütze.",
  accessoryOffSurface: (name: string) =>
    `${name} gehört auf einen Tisch oder ins Regal.`,
  wrongSlot: (name: string, slot: string) =>
    `${name} passt nicht auf den Platz für ${slot}.`,
  causes: {
    deleted: "das Möbel gelöscht wurde",
    unkept: "das Möbel auf «Entfernen» steht",
    frame: "der Rahmen geändert wurde",
    redetected: "die Möbel neu erkannt wurden",
  },
  arranged: (count: number) =>
    `Die Wand ist nach der Vorgabe bestückt: ${placesDe(count)}.`,
  collection: (count: number) =>
    `Neue Marke: ${placesDe(count)} geleert. «Rückgängig» holt die Bestückung zurück.`,
  noFreeHead: (name: string) =>
    `Kein freier Kopf für ${name}. Eine Puppe hinzufügen oder ihr den Hut abnehmen.`,
  noFreePosition: (name: string) =>
    `Kein freier Platz für ${name}. Ein Möbel hinzufügen oder einen Platz leeren.`,
  stackFull: (min: number, max: number) =>
    `Hier passt nichts dazu: Ein Stapel hat mindestens ${String(min)} und höchstens ${String(max)} Teile.`,
  merged: (quantity: number, name: string, rest: number) =>
    `Stapel zusammengelegt: ${String(quantity)} Teile ${name}.${
      rest === 0 ? "" : ` ${String(rest)} bleiben am alten Platz.`
    }`,
  replaces: (added: string, removed: string) => `${added} ersetzt ${removed}.`,
  adjusted: (name: string, display: string) =>
    `${name}: Darstellung angepasst auf ${display}.`,
  gone: (names: string, several: boolean, cause: string) =>
    `${names} ${several ? "wurden" : "wurde"} entfernt, weil ${cause}.`,
  positionsGone: (names: string, several: boolean) =>
    several
      ? `${names} wurden entfernt, weil die Plätze weggefallen sind.`
      : `${names} wurde entfernt, weil der Platz weggefallen ist.`,
};

const en: typeof de = {
  displays: {
    hanging_front: "Hanging, front",
    hanging_side: "Hanging, side",
    folded_single: "Folded, single",
    folded_stack: "Folded, stacked",
    flat: "Laid flat",
    worn: "Worn",
    standing: "Standing",
  },
  mannequinSlots: ["Top", "Bottom", "Head"],
  undressed: "undressed",
  rail: (n) => `Section ${String(n)}`,
  shelf: (level, position) =>
    `Level ${String(level)}, position ${String(position)}`,
  position: (n) => `Position ${String(n)}`,
  empty: "empty",
  dressDetail: "Click, then choose a piece from the collection",
  stillUndressed: (fixture) => `${fixture} · still undressed`,
  slotMissing: (fixture, slot) => `${fixture} · ${slot} still missing`,
  and: "and",
  refusedSlots: { bottomOnTop: "a top", topOnBottom: "a bottom" },
  hatOffHead: (name) => `${name} belongs on the head of a mannequin.`,
  headNotHat: "Only a hat or a cap fits on the head.",
  accessoryOffSurface: (name) => `${name} belongs on a table or on a shelf.`,
  wrongSlot: (name, slot) => `${name} does not fit the position for ${slot}.`,
  causes: {
    deleted: "the fixture was deleted",
    unkept: "the fixture is set to “Remove”",
    frame: "the frame was changed",
    redetected: "the fixtures were detected again",
  },
  arranged: (count) =>
    `The wall is stocked by the guideline: ${placesEn(count)}.`,
  collection: (count) =>
    `New brand: ${placesEn(count)} cleared. “Undo” brings the stocking back.`,
  noFreeHead: (name) =>
    `No free head for ${name}. Add a mannequin or take the hat off one.`,
  noFreePosition: (name) =>
    `No free position for ${name}. Add a fixture or clear a position.`,
  stackFull: (min, max) =>
    `Nothing fits here: a stack has at least ${String(min)} and at most ${String(max)} pieces.`,
  merged: (quantity, name, rest) =>
    `Stack merged: ${String(quantity)} pieces of ${name}.${
      rest === 0 ? "" : ` ${String(rest)} stay in the old position.`
    }`,
  replaces: (added, removed) => `${added} replaces ${removed}.`,
  adjusted: (name, display) => `${name}: display adjusted to ${display}.`,
  gone: (names, several, cause) =>
    `${names} ${several ? "were" : "was"} removed because ${cause}.`,
  positionsGone: (names, several) =>
    several
      ? `${names} were removed because the positions are gone.`
      : `${names} was removed because the position is gone.`,
};

export const LABELS_TEXT = { de, en };

const text = () => LABELS_TEXT[currentLang()];

/** The name of a display in the page's language: "Hängend frontal" / "Hanging, front". */
export const displayName = (display: Display): string =>
  text().displays[display];

export const fixtureName = (fixture: Fixture): string =>
  fixtureTypeName(fixture.type);

/** The text of a fixture's tag in the sketch; an undressed mannequin is marked as such. */
export const tagText = (fixture: Fixture): string =>
  [
    fixtureName(fixture),
    ...(isUndressed(fixture) ? [text().undressed] : []),
  ].join(" · ");

/** "Abschnitt 1", "Boden 2, Platz 1", "Platz 3", "Oberteil"; counted from 1, rows from the top. */
export function slotName(fixture: Fixture, slotIndex: number): string {
  const t = text();
  const column = slotIndex % fixture.columns;
  const row = Math.floor(slotIndex / fixture.columns);
  switch (fixture.type) {
    case "rail":
      return t.rail(slotIndex + 1);
    case "shelf":
      return t.shelf(row + 1, column + 1);
    case "table":
      return t.position(slotIndex + 1);
    case "mannequin":
      return t.mannequinSlots[slotIndex] ?? t.position(slotIndex + 1);
    case "cabinet":
      return t.position(slotIndex + 1);
  }
}

/** The product of the collection with this id, if it has one. */
export const productOf = (
  products: readonly Product[],
  productId: string,
): Product | undefined => products.find(({ id }) => id === productId);

/** A product's name in the page's language; an id the collection does not know is shown as it is. */
export const productName = (
  products: readonly Product[],
  productId: string,
): string => {
  const product = productOf(products, productId);
  return product === undefined
    ? productId
    : productText(product, currentLang()).name;
};

/** The accessible name of a slot button: "Kleiderstange, Abschnitt 1: Mantel" or "...: leer". */
export const slotLabel = (
  fixture: Fixture,
  slotIndex: number,
  products: readonly Product[],
): string => {
  const placement = fixture.slots[slotIndex] ?? null;
  const what =
    placement === null
      ? text().empty
      : productName(products, placement.productId);
  return `${fixtureName(fixture)}, ${slotName(fixture, slotIndex)}: ${what}`;
};

/** "Gefaltet gestapelt (3)" for a stack and "Hängend frontal (3)" for a group, else the name. */
const placementDisplayText = (placement: Placement): string =>
  placement.display === "folded_stack" || placement.quantity > 1
    ? `${displayName(placement.display)} (${String(placement.quantity)})`
    : displayName(placement.display);

const reasonPart = (
  project: Project,
  fixture: Fixture,
  slotIndex: number,
): { readonly reason?: string } => {
  const reason = reasonFor(project, { fixtureId: fixture.id, slotIndex });
  return reason === undefined ? {} : { reason };
};

export type OverviewRow = {
  readonly fixtureId: string;
  /** The slot a click selects. */
  readonly slotIndex: number;
  /** "Mantel · Hängend frontal". */
  readonly title: string;
  /** "Kleiderstange, Abschnitt 1". */
  readonly detail: string;
  /** The AI's reason for this placement, while the slot still holds what it proposed. */
  readonly reason?: string;
};

/**
 * One row per placement: fixtures in their order, slots in index order. A mannequin that wears
 * nothing has a row of its own, so it is not forgotten; its click selects its first slot. A
 * mannequin that wears only one item has, next to that row, one for the slot still empty.
 */
export function overviewRows(
  project: Project,
  products: readonly Product[],
): readonly OverviewRow[] {
  return project.fixtures.flatMap((fixture): OverviewRow[] => {
    if (isUndressed(fixture)) {
      return [
        {
          fixtureId: fixture.id,
          slotIndex: 0,
          title: text().stillUndressed(fixtureName(fixture)),
          detail: text().dressDetail,
        },
      ];
    }
    return fixture.slots.flatMap((placement, slotIndex): OverviewRow[] =>
      placement === null
        ? fixture.type === "mannequin" && slotIndex !== MANNEQUIN_HEAD_SLOT
          ? [
              {
                fixtureId: fixture.id,
                slotIndex,
                title: text().slotMissing(
                  fixtureName(fixture),
                  slotName(fixture, slotIndex),
                ),
                detail: text().dressDetail,
              },
            ]
          : []
        : [
            {
              fixtureId: fixture.id,
              slotIndex,
              title: `${productName(products, placement.productId)} · ${placementDisplayText(placement)}`,
              detail: `${fixtureName(fixture)}, ${slotName(fixture, slotIndex)}`,
              ...reasonPart(project, fixture, slotIndex),
            },
          ],
    );
  });
}

const joinNames = (names: readonly string[]): string =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} ${text().and} ${names.at(-1) ?? ""}`;

/** The sentence for a piece a slot does not take. */
function refusedText(refusal: SlotRefusal, name: string): string {
  const t = text();
  switch (refusal) {
    case "hatOffHead":
      return t.hatOffHead(name);
    case "headNotHat":
      return t.headNotHat;
    case "accessoryOffSurface":
      return t.accessoryOffSurface(name);
    default:
      return t.wrongSlot(name, t.refusedSlots[refusal]);
  }
}

/** The line for a placement the user did not remove themselves: "Mantel ersetzt Seidenkleid." */
export function noticeText(
  notice: Notice,
  products: readonly Product[],
): string {
  const t = text();
  if (notice.kind === "arranged") {
    return t.arranged(notice.count);
  }
  if (notice.kind === "collection") {
    return t.collection(notice.count);
  }
  if (notice.kind === "full") {
    const name = productName(products, notice.productId);
    return productOf(products, notice.productId)?.category === "hat"
      ? t.noFreeHead(name)
      : t.noFreePosition(name);
  }
  if (notice.kind === "stackFull") {
    return t.stackFull(MIN_STACK, MAX_STACK);
  }
  if (notice.kind === "merged") {
    return t.merged(
      notice.quantity,
      productName(products, notice.productId),
      notice.rest,
    );
  }
  if (notice.kind === "refused") {
    return refusedText(notice.refusal, productName(products, notice.productId));
  }
  if (notice.kind === "replaced") {
    return t.replaces(
      productName(products, notice.added),
      productName(products, notice.removed),
    );
  }
  if (notice.kind === "adjusted") {
    return notice.garments
      .map(({ productId, display }) =>
        t.adjusted(productName(products, productId), displayName(display)),
      )
      .join(" ");
  }
  const names = notice.productIds.map((id) => productName(products, id));
  if (notice.kind === "fixtureGone") {
    return t.gone(joinNames(names), names.length !== 1, t.causes[notice.cause]);
  }
  return t.positionsGone(joinNames(names), names.length !== 1);
}
