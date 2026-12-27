import type { Fixture, Product } from "@vm-planner/wall";
import { currentLang } from "../lang.ts";
import { fixtureBox } from "../step2/geometry.ts";
import {
  displayName,
  fixtureName,
  productOf,
  slotName,
} from "../step2/labels.ts";
import { GUIDE_SHEET_TEXT } from "./text-guide.ts";

/** One occupied slot: what goes where, how, and how many. */
export type GuideRow = {
  /** "Abschnitt 1", "Boden 2, Platz 1". */
  readonly place: string;
  readonly productId: string;
  /** `undefined` for a product the collection does not know; the row then shows its id. */
  readonly product: Product | undefined;
  readonly display: string;
  readonly quantity: number;
};

export type GuideFixture = {
  /** The number in the sketch and in the list, counted from 1 from left to right. */
  readonly number: number;
  readonly id: string;
  /** "1 · Kleiderstange · vorhanden" ("1 · Rail · existing"). */
  readonly title: string;
  /** Occupied slots only, in index order; empty when the fixture carries nothing. */
  readonly rows: readonly GuideRow[];
  /** Where the number sits over the sketch, as fractions of it. */
  readonly badge: BadgePosition;
};

export type GuideTotal = {
  readonly productId: string;
  readonly product: Product | undefined;
  readonly quantity: number;
};

export type Guide = {
  readonly fixtures: readonly GuideFixture[];
  /** Every product once, summed over all fixtures; the collection's order, unknown products last. */
  readonly totals: readonly GuideTotal[];
};

/** A point over the sketch as fractions of its width and height; the origin is the top left. */
export type BadgePosition = { readonly left: number; readonly top: number };

const clampUnit = (value: number): number => Math.min(Math.max(value, 0), 1);

/**
 * Where a fixture's number sits: the middle of its box's top edge. The box is the one the sketch
 * draws the fixture in (`fixtureBox`, in fractions of the region, which the sketch fills), so the
 * number lands on the fixture; held inside the sketch for a fixture that reaches beyond it.
 */
export function badgePosition(fixture: Fixture): BadgePosition {
  const box = fixtureBox(fixture);
  return {
    left: clampUnit(box.left + box.width / 2),
    top: clampUnit(box.top),
  };
}

/** Left to right by `x`; fixtures at the same `x` by id. Does not touch its input. */
export function inGuideOrder(fixtures: readonly Fixture[]): readonly Fixture[] {
  return [...fixtures].sort(
    (a, b) => a.x - b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

function rowsOf(fixture: Fixture, products: readonly Product[]): GuideRow[] {
  return fixture.slots.flatMap((slot, index): GuideRow[] =>
    slot === null
      ? []
      : [
          {
            place: slotName(fixture, index),
            productId: slot.productId,
            product: productOf(products, slot.productId),
            display: displayName(slot.display),
            quantity: slot.quantity,
          },
        ],
  );
}

function totalsOf(
  fixtures: readonly GuideFixture[],
  products: readonly Product[],
): readonly GuideTotal[] {
  const sums = new Map<string, number>();
  for (const { rows } of fixtures) {
    for (const row of rows) {
      sums.set(row.productId, (sums.get(row.productId) ?? 0) + row.quantity);
    }
  }
  const known = products.flatMap((product): GuideTotal[] => {
    const quantity = sums.get(product.id);
    return quantity === undefined
      ? []
      : [{ productId: product.id, product, quantity }];
  });
  const unknown = [...sums]
    .filter(([id]) => productOf(products, id) === undefined)
    .map(([productId, quantity]): GuideTotal => ({
      productId,
      product: undefined,
      quantity,
    }));
  return [...known, ...unknown];
}

/**
 * The placement guide of an arrangement: the fixtures numbered from left to right, each with its
 * occupied slots, and the pieces summed per product for the pick list. Empty slots are left out;
 * a folded stack counts its quantity.
 */
export function buildGuide(
  fixtures: readonly Fixture[],
  products: readonly Product[],
): Guide {
  const t = GUIDE_SHEET_TEXT[currentLang()];
  const numbered = inGuideOrder(fixtures).map(
    (fixture, index): GuideFixture => {
      const number = index + 1;
      return {
        number,
        id: fixture.id,
        title: `${String(number)} · ${fixtureName(fixture)} · ${fixture.origin === "detected" ? t.existing : t.added}`,
        rows: rowsOf(fixture, products),
        badge: badgePosition(fixture),
      };
    },
  );
  return { fixtures: numbered, totals: totalsOf(numbered, products) };
}
