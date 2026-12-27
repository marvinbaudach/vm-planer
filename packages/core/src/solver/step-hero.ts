import type { RuleOf } from "../schemas/rules.ts";
import { ZONE_NAMES } from "../zones.ts";
import { addReason, placeProduct, productKey, removeProduct } from "./board.ts";
import {
  heroSelector,
  rulesOfType,
  selectProducts,
  warn,
  type Ctx,
} from "./context.ts";
import { bestSlot } from "./ranking.ts";
import { heroReason } from "./reasons.ts";

/** Step 3: `heroAtEyeLevel` rules move the selected products into `eye` slots. */
export function placeHeroes(ctx: Ctx): void {
  const { board } = ctx;
  const heroPieces = new Set<string>();
  /** The first rule that found no eye-level slot store-wide for a piece. */
  let shortfallRule: RuleOf<"heroAtEyeLevel"> | undefined;
  for (const rule of rulesOfType(ctx.rules, "heroAtEyeLevel")) {
    const selected = selectProducts(ctx, heroSelector(rule));
    if (selected.length === 0) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `‘${rule.source.text}’ matches no product in the catalog.`,
      });
      continue;
    }
    const reason = { ruleId: rule.id, text: heroReason(rule.source.text) };
    for (const product of selected) {
      heroPieces.add(product.id);
      const current = board.productSlot.get(product.id);
      if (current?.band === "eye") {
        addReason(board, productKey(product.id), reason);
        continue;
      }
      if (current) {
        // Zone-assigned by step 2: the zone stays, only the slot may change.
        removeProduct(board, product.id);
        const target = bestSlot(ctx, product, {
          zone: current.zone,
          band: "eye",
        });
        if (target) {
          placeProduct(board, product.id, target);
          addReason(board, productKey(product.id), reason);
        } else {
          placeProduct(board, product.id, current);
          const winner = ctx.claims.get(product.id)?.rule.source.text;
          warn(ctx, {
            ruleId: rule.id,
            kind: "unsatisfiable",
            message: `${product.name} stays in the ${ZONE_NAMES[current.zone]}${winner ? `, kept there by ‘${winner}’` : ""}; no free eye-level slot there for ‘${rule.source.text}’.`,
          });
        }
        continue;
      }
      const slot = bestSlot(ctx, product, { band: "eye" });
      if (slot) {
        placeProduct(board, product.id, slot);
        addReason(board, productKey(product.id), reason);
      } else {
        shortfallRule ??= rule;
      }
    }
  }
  if (shortfallRule) {
    // One warning for all hero rules, counting each piece once.
    const atEye = [...heroPieces].filter(
      (id) => board.productSlot.get(id)?.band === "eye",
    ).length;
    warn(ctx, {
      ruleId: shortfallRule.id,
      kind: "unsatisfiable",
      message: `${String(heroPieces.size)} hero pieces but only ${String(atEye)} eye-level slots for ‘${shortfallRule.source.text}’.`,
    });
  }
}
