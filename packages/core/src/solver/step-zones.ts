import type { Product } from "../schemas/catalog.ts";
import type { RuleOf } from "../schemas/rules.ts";
import { resolveZone, ZONE_NAMES } from "../zones.ts";
import type { SlotKind, Zone } from "../vocab.ts";
import { addReason, placeProduct, productKey } from "./board.ts";
import {
  heroSelector,
  rulesOfType,
  selectProducts,
  warn,
  type Claim,
  type Ctx,
} from "./context.ts";
import {
  conflictWarning,
  fallbackReason,
  fallbackWarning,
  zonePlacementReason,
} from "./reasons.ts";
import { bestSlot } from "./ranking.ts";

function heroIds(ctx: Ctx): Set<string> {
  return new Set(
    rulesOfType(ctx.rules, "heroAtEyeLevel").flatMap((rule) =>
      selectProducts(ctx, heroSelector(rule)).map((p) => p.id),
    ),
  );
}

/** Hero pieces first, then the rest; both by id (the catalog is sorted). */
function placementOrder(
  selected: readonly Product[],
  heroes: ReadonlySet<string>,
) {
  return [
    ...selected.filter((p) => heroes.has(p.id)),
    ...selected.filter((p) => !heroes.has(p.id)),
  ];
}

function reportConflicts(
  ctx: Ctx,
  rule: RuleOf<"zonePlacement">,
  conflicts: readonly { product: Product; claim: Claim }[],
): void {
  const seen = new Set<string>();
  for (const { claim } of conflicts) {
    if (seen.has(claim.rule.id)) continue;
    seen.add(claim.rule.id);
    const names = conflicts
      .filter((c) => c.claim.rule.id === claim.rule.id)
      .map((c) => c.product.name)
      .join(", ");
    warn(ctx, {
      ruleId: rule.id,
      kind: "unsatisfiable",
      message: `${conflictWarning(rule.source.text, claim.rule.source.text)} ${names} stays in the ${ZONE_NAMES[claim.placedZone]}.`,
    });
  }
}

/** Step 2: `zonePlacement` rules assign the selected products to slots of a zone. */
export function placeInZones(ctx: Ctx): void {
  const heroes = heroIds(ctx);
  for (const rule of rulesOfType(ctx.rules, "zonePlacement")) {
    const selected = selectProducts(ctx, rule.selector);
    if (selected.length === 0) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `‘${rule.source.text}’ matches no product in the catalog.`,
      });
      continue;
    }
    // A claim made for another requested zone wins, whatever the fallbacks do.
    const conflicts = selected.flatMap((product) => {
      const claim = ctx.claims.get(product.id);
      return claim && claim.zone !== rule.zone ? [{ product, claim }] : [];
    });
    reportConflicts(ctx, rule, conflicts);
    const candidates = selected.filter(
      (product) => !conflicts.some((c) => c.product === product),
    );
    if (candidates.length === 0) continue;

    const kinds = new Set<SlotKind>(candidates.flatMap((p) => p.presentations));
    const resolved = resolveZone(rule.zone, (zone) =>
      (ctx.slotsByZone.get(zone) ?? []).some((slot) => kinds.has(slot.kind)),
    );
    if (!resolved) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `No slot for these pieces in the ${ZONE_NAMES[rule.zone]} or its fallback zones, so ‘${rule.source.text}’ cannot apply.`,
      });
      continue;
    }
    if (resolved.fallback) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "zoneFallback",
        message: fallbackWarning(rule.zone, resolved.zone, rule.source.text),
      });
    }
    const reasonFor = (placedZone: Zone): string =>
      placedZone === rule.zone
        ? zonePlacementReason(placedZone, rule.source.text)
        : fallbackReason(rule.zone, placedZone, rule.source.text);

    const unplaced: Product[] = [];
    for (const product of placementOrder(candidates, heroes)) {
      // An existing claim has the same requested zone, so the product is
      // already placed; only a product that finds a slot is claimed.
      const claimed = ctx.claims.get(product.id);
      if (!claimed) {
        const slot = bestSlot(ctx, product, { zone: resolved.zone });
        if (!slot) {
          unplaced.push(product);
          continue;
        }
        placeProduct(ctx.board, product.id, slot);
        ctx.claims.set(product.id, {
          zone: rule.zone,
          placedZone: resolved.zone,
          rule,
        });
      }
      addReason(ctx.board, productKey(product.id), {
        ruleId: rule.id,
        // Explain where the product sits, not where this rule's other pieces went.
        text: reasonFor(claimed?.placedZone ?? resolved.zone),
      });
    }
    if (unplaced.length > 0) {
      warn(ctx, {
        ruleId: rule.id,
        kind: "unsatisfiable",
        message: `Only ${String(selected.length - unplaced.length - conflicts.length)} of ${String(selected.length)} pieces for ‘${rule.source.text}’ fit in the ${ZONE_NAMES[resolved.zone]}; ${unplaced.map((p) => p.name).join(", ")} left for default fill.`,
      });
    }
  }
}
