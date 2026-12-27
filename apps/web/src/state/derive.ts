import {
  catalog as bundledCatalog,
  deriveSlots,
  FORMATS,
  solve,
  type Catalog,
  type Look,
  type Placement,
  type Product,
  type RuleSet,
  type Slot,
  type SolveResult,
  type StoreFormat,
} from "@vm-planner/core";
import { appliedRules, type AppState } from "./app-state.ts";

/** A placement together with the slot it occupies. */
export type PlacedItem = {
  placement: Placement;
  slot: Slot;
};

/** Everything the panels and the scene read, solved from the state in one pass. */
export type DerivedView = {
  catalog: Catalog;
  format: StoreFormat;
  /** The text `ruleSet` was resolved against. */
  guideline: string;
  ruleSet: RuleSet;
  slots: readonly Slot[];
  result: SolveResult;
  /** A product sits in at most one slot of its own (it may also appear in a look). */
  byProduct: ReadonlyMap<string, PlacedItem>;
  byLook: ReadonlyMap<string, PlacedItem>;
  unplacedProducts: readonly Product[];
  unplacedLooks: readonly Look[];
  /** Placements whose reasons cite a `heroAtEyeLevel` rule, in slot order. */
  heroTargets: readonly PlacedItem[];
};

/** Solves the current format against the applied rules. Cheap enough to run per render. */
export function derive(
  state: AppState,
  catalog: Catalog = bundledCatalog,
): DerivedView {
  const { guideline, ruleSet } = appliedRules(state);
  return deriveFrom(FORMATS[state.formatId], guideline, ruleSet, catalog);
}

/** `derive` for explicit inputs, e.g. a trimmed format in a test. */
export function deriveFrom(
  format: StoreFormat,
  guideline: string,
  ruleSet: RuleSet,
  catalog: Catalog,
): DerivedView {
  const result = solve(ruleSet, format, catalog);
  const slots = deriveSlots(format);
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));

  const byProduct = new Map<string, PlacedItem>();
  const byLook = new Map<string, PlacedItem>();
  const placed: PlacedItem[] = [];
  for (const placement of result.placements) {
    const slot = slotById.get(placement.slotId);
    if (!slot) continue;
    const item: PlacedItem = { placement, slot };
    placed.push(item);
    if (placement.kind === "product") byProduct.set(placement.productId, item);
    else byLook.set(placement.lookId, item);
  }

  const heroRuleIds = new Set(
    ruleSet.rules
      .filter((rule) => rule.type === "heroAtEyeLevel")
      .map((rule) => rule.id),
  );
  const heroTargets = placed.filter((item) =>
    item.placement.reasons.some((reason) => heroRuleIds.has(reason.ruleId)),
  );

  return {
    catalog,
    format,
    guideline,
    ruleSet,
    slots,
    result,
    byProduct,
    byLook,
    unplacedProducts: catalog.products.filter((p) => !byProduct.has(p.id)),
    unplacedLooks: catalog.looks.filter((l) => !byLook.has(l.id)),
    heroTargets,
  };
}
