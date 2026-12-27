import type { Product } from "../schemas/catalog.ts";
import type { Slot } from "../schemas/format.ts";
import type { Fixture } from "../schemas/format.ts";
import { compareCodeUnits } from "../compare.ts";
import { CATEGORIES, type Category } from "../vocab.ts";
import { addReason, placeProduct, productKey, removeProduct } from "./board.ts";
import type { Ctx } from "./context.ts";
import { gradientReason, groupingReason } from "./reasons.ts";

const ROW_NOUN: Readonly<Record<Fixture["type"], string>> = {
  rail: "rail",
  wallShelf: "shelf",
  table: "table",
  mannequin: "mannequin",
};

function rowsOf(ctx: Ctx): Map<string, Slot[]> {
  const rows = new Map<string, Slot[]>();
  for (const slot of ctx.slots) {
    if (slot.kind === "mannequin") continue;
    const row = rows.get(slot.row);
    if (row) row.push(slot);
    else rows.set(slot.row, [slot]);
  }
  return rows;
}

/** The categories a grouping lists, then the others in canonical order. */
function groupIndexOf(order: readonly Category[]): (p: Product) => number {
  const full = [...order, ...CATEGORIES.filter((c) => !order.includes(c))];
  return (product) => full.indexOf(product.category);
}

/**
 * Step 5: per row, sort by group, then lightness, then id, and spread the
 * k products over the row's n slots. Products never leave their row, so band
 * and cap counts are preserved.
 */
export function orderRows(ctx: Ctx): void {
  const { board } = ctx;
  const productsById = new Map(ctx.products.map((p) => [p.id, p]));
  const productAt = new Map(
    [...board.productSlot].map(([productId, slot]) => [slot.id, productId]),
  );
  for (const slots of rowsOf(ctx).values()) {
    const first = slots[0];
    if (!first) continue;
    const onRow = slots.flatMap((slot) => {
      const productId = productAt.get(slot.id);
      const product = productId && productsById.get(productId);
      return product ? [product] : [];
    });
    if (onRow.length === 0) continue;

    const grouping = ctx.groupings.get(first.zone);
    const gradient = ctx.gradients.get(first.zone);
    const groupIndex = grouping ? groupIndexOf(grouping.order) : () => 0;
    const sign = gradient?.direction === "darkToLight" ? 1 : -1;
    const sorted = [...onRow].sort(
      (a, b) =>
        groupIndex(a) - groupIndex(b) ||
        (gradient ? sign * (a.color.lightness - b.color.lightness) : 0) ||
        compareCodeUnits(a.id, b.id),
    );

    for (const product of onRow) removeProduct(board, product.id);
    sorted.forEach((product, i) => {
      const target =
        slots[Math.floor(((i + 0.5) * slots.length) / sorted.length)];
      // Holds because the products on a row never outnumber its slots.
      if (!target)
        throw new Error(`No slot on row ${first.row} for ${product.id}.`);
      placeProduct(board, product.id, target);
    });

    const fixture = ctx.fixtureById.get(first.fixtureId);
    const noun = fixture ? ROW_NOUN[fixture.type] : "row";
    for (const product of sorted) {
      if (grouping) {
        addReason(board, productKey(product.id), {
          ruleId: grouping.id,
          text: groupingReason(grouping.order, grouping.source.text),
        });
      }
      if (gradient) {
        addReason(board, productKey(product.id), {
          ruleId: gradient.id,
          text: gradientReason(gradient.direction, noun, gradient.source.text),
        });
      }
    }
  }
}
