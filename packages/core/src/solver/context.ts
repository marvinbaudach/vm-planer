import { byId } from "../compare.ts";
import { matchSelector } from "../helpers.ts";
import type { Catalog, Look, Product } from "../schemas/catalog.ts";
import type { Fixture, Slot, StoreFormat } from "../schemas/format.ts";
import type { Rule, RuleOf, RuleType, Selector } from "../schemas/rules.ts";
import type { Warning } from "../schemas/solution.ts";
import { deriveSlots } from "../slots.ts";
import type { Zone } from "../vocab.ts";
import { createBoard, type Board } from "./board.ts";

/**
 * A zone claim exists only for a product that was actually placed by a
 * `zonePlacement` rule. `zone` is the zone the rule asked for; `placedZone`
 * is where the product sits, which differs after a fallback.
 */
export type Claim = {
  zone: Zone;
  placedZone: Zone;
  rule: RuleOf<"zonePlacement">;
};

/** Everything the five steps share. Built once per `solve` call. */
export type Ctx = {
  readonly format: StoreFormat;
  readonly slots: readonly Slot[];
  readonly slotsByZone: ReadonlyMap<Zone, readonly Slot[]>;
  readonly fixtureById: ReadonlyMap<string, Fixture>;
  readonly products: readonly Product[];
  readonly looks: readonly Look[];
  /** Rules in guideline order: `source.start`, then index in the rule set. */
  readonly rules: readonly Rule[];
  readonly board: Board;
  readonly warnings: Warning[];
  /** Products placed by an earlier `zonePlacement` rule, keyed by product id. */
  readonly claims: Map<string, Claim>;
  /** Earliest `maxPerFixture` rule covering each zone. */
  readonly caps: ReadonlyMap<Zone, RuleOf<"maxPerFixture">>;
  readonly gradients: ReadonlyMap<Zone, RuleOf<"colorGradient">>;
  readonly groupings: ReadonlyMap<Zone, RuleOf<"groupByCategory">>;
};

export type BaseCtx = Omit<Ctx, "caps" | "gradients" | "groupings">;

function inGuidelineOrder(rules: readonly Rule[]): Rule[] {
  return rules
    .map((rule, index) => ({ rule, index }))
    .sort(
      (a, b) => a.rule.source.start - b.rule.source.start || a.index - b.index,
    )
    .map(({ rule }) => rule);
}

function groupByZone(slots: readonly Slot[]): Map<Zone, Slot[]> {
  const byZone = new Map<Zone, Slot[]>();
  for (const slot of slots) {
    const list = byZone.get(slot.zone);
    if (list) list.push(slot);
    else byZone.set(slot.zone, [slot]);
  }
  return byZone;
}

export function createBaseCtx(
  rules: readonly Rule[],
  format: StoreFormat,
  catalog: Catalog,
): BaseCtx {
  const slots = deriveSlots(format);
  return {
    format,
    slots,
    slotsByZone: groupByZone(slots),
    fixtureById: new Map(format.fixtures.map((f) => [f.id, f])),
    products: [...catalog.products].sort(byId),
    looks: [...catalog.looks].sort(byId),
    rules: inGuidelineOrder(rules),
    board: createBoard(),
    warnings: [],
    claims: new Map(),
  };
}

export function rulesOfType<T extends RuleType>(
  rules: readonly Rule[],
  type: T,
): RuleOf<T>[] {
  return rules.filter((rule): rule is RuleOf<T> => rule.type === type);
}

export function isEmptySelector(selector: Selector): boolean {
  return (
    !selector.productIds?.length &&
    !selector.categories?.length &&
    !selector.tags?.length
  );
}

/** Products selected by `selector`, sorted by id. */
export function selectProducts(
  ctx: Pick<Ctx, "products">,
  selector: Selector,
): Product[] {
  return ctx.products.filter((product) => matchSelector(product, selector));
}

/** An omitted or empty hero selector means `{ tags: ['hero'] }`. */
export function heroSelector(rule: RuleOf<"heroAtEyeLevel">): Selector {
  return isEmptySelector(rule.selector) ? { tags: ["hero"] } : rule.selector;
}

export function warn(ctx: Pick<Ctx, "warnings">, warning: Warning): void {
  ctx.warnings.push(warning);
}
