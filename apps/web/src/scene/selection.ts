import type { Placement } from "@vm-planner/core";
import type { RuleEffect } from "../domain/rule-effects.ts";
import type { Selection } from "../state/app-state.ts";

/** A pointer that travelled further than this between press and release was an orbit drag. */
export const CLICK_MAX_DELTA_PX = 3;

export function isClick(deltaPx: number): boolean {
  return deltaPx <= CLICK_MAX_DELTA_PX;
}

/** What clicking a placed item selects: a product, or the look of a mannequin. */
export function selectionFor(placement: Placement): Selection {
  return placement.kind === "product"
    ? { kind: "product", productId: placement.productId }
    : { kind: "look", lookId: placement.lookId };
}

export function isProductSelected(
  selection: Selection | null,
  productId: string,
): boolean {
  return selection?.kind === "product" && selection.productId === productId;
}

export function isLookSelected(
  selection: Selection | null,
  lookId: string,
): boolean {
  return selection?.kind === "look" && selection.lookId === lookId;
}

export function isPlacementSelected(
  selection: Selection | null,
  placement: Placement,
): boolean {
  return placement.kind === "product"
    ? isProductSelected(selection, placement.productId)
    : isLookSelected(selection, placement.lookId);
}

/** The products and looks of the emphasised rule, which the scene outlines like a selection. */
export type Emphasis = {
  productIds: ReadonlySet<string>;
  lookIds: ReadonlySet<string>;
};

const NO_EMPHASIS: Emphasis = { productIds: new Set(), lookIds: new Set() };

/** The pieces of rule `ruleId` among `effects`; nothing for no rule or an unknown one. */
export function emphasisOf(
  effects: readonly RuleEffect[],
  ruleId: string | null,
): Emphasis {
  const effect =
    ruleId === null ? undefined : effects.find((e) => e.rule.id === ruleId);
  return effect === undefined
    ? NO_EMPHASIS
    : {
        productIds: new Set(effect.productIds),
        lookIds: new Set(effect.lookIds),
      };
}

/** A product is outlined when it is the selection or a piece of the emphasised rule. */
export function isProductOutlined(
  selection: Selection | null,
  emphasis: Emphasis,
  productId: string,
): boolean {
  return (
    isProductSelected(selection, productId) ||
    emphasis.productIds.has(productId)
  );
}

/**
 * What a look must be told its selection is: `LookOnMannequin` outlines from
 * its `selection` prop alone, so an emphasised look gets a selection that
 * picks it. Otherwise the real selection passes through, because the worn
 * pieces read it too.
 */
export function lookSelectionFor(
  selection: Selection | null,
  emphasis: Emphasis,
  lookId: string,
): Selection | null {
  return emphasis.lookIds.has(lookId) ? { kind: "look", lookId } : selection;
}
