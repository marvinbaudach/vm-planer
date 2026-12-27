import { compareCodeUnits } from "../compare.ts";
import type { Catalog } from "../schemas/catalog.ts";
import type { StoreFormat } from "../schemas/format.ts";
import type { RuleSet } from "../schemas/rules.ts";
import type { Placement, SolveResult } from "../schemas/solution.ts";
import { lookKey, productKey } from "./board.ts";
import { createBaseCtx, type Ctx } from "./context.ts";
import { withScopes } from "./scopes.ts";
import { defaultFill } from "./step-fill.ts";
import { placeHeroes } from "./step-hero.ts";
import { placeLooks } from "./step-looks.ts";
import { orderRows } from "./step-order.ts";
import { placeInZones } from "./step-zones.ts";

function collect(ctx: Ctx): Placement[] {
  const { board } = ctx;
  const products = [...board.productSlot].map(
    ([productId, slot]): Placement => ({
      kind: "product",
      productId,
      slotId: slot.id,
      reasons: [...(board.reasons.get(productKey(productId)) ?? [])],
    }),
  );
  const looks = [...board.lookSlot].map(([lookId, slot]): Placement => ({
    kind: "look",
    lookId,
    slotId: slot.id,
    reasons: [...(board.reasons.get(lookKey(lookId)) ?? [])],
  }));
  return [...products, ...looks].sort((a, b) =>
    compareCodeUnits(a.slotId, b.slotId),
  );
}

/**
 * Deterministic five-step solver: looks, zone placement, hero at eye level, default fill,
 * ordering per row. Inputs are never mutated.
 */
export function solve(
  ruleSet: RuleSet,
  format: StoreFormat,
  catalog: Catalog,
): SolveResult {
  const ctx = withScopes(createBaseCtx(ruleSet.rules, format, catalog));
  placeLooks(ctx);
  placeInZones(ctx);
  placeHeroes(ctx);
  defaultFill(ctx);
  orderRows(ctx);
  return { placements: collect(ctx), warnings: [...ctx.warnings] };
}
