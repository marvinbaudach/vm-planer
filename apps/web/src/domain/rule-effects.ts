import {
  matchSelector,
  ZONE_NAMES,
  type Rule,
  type Selector,
  type Warning,
  type Zone,
} from "@vm-planner/core";
import type { DerivedView } from "../state/derive.ts";
import { ruleLabel } from "./rule-label.ts";

export type RuleStatus = "applied" | "adapted" | "partly" | "failed";

/** What the solver made of one rule, as the "What the agent understood" cards show it. */
export type RuleEffect = {
  rule: Rule;
  /** The rule's one-line label ("Colour gradient from light to dark ..."). */
  label: string;
  status: RuleStatus;
  /** "Applied", "Adapted", "Partly" or "Couldn't follow". */
  statusLabel: string;
  /** What the status adds: "9 pieces", "2 of 3 pieces", "placed at the entrance"; null if nothing. */
  detail: string | null;
  /** Distinct products whose placement reasons cite the rule. */
  productIds: readonly string[];
  /** Distinct looks whose placement reasons cite the rule. */
  lookIds: readonly string[];
  /** The rule's own `unsatisfiable` and `zoneFallback` warnings, in solver order. */
  warnings: readonly Warning[];
};

const STATUS_LABELS: Readonly<Record<RuleStatus, string>> = {
  applied: "Applied",
  adapted: "Adapted",
  partly: "Partly",
  failed: "Couldn't follow",
};

const pieces = (count: number): string =>
  `${String(count)} ${count === 1 ? "piece" : "pieces"}`;

/** The solver's `heroSelector`: an empty hero selector means the `hero` tag. */
function effectiveSelector(rule: Rule): Selector | null {
  if (rule.type === "zonePlacement") return rule.selector;
  if (rule.type !== "heroAtEyeLevel") return null;
  const { productIds, categories, tags } = rule.selector;
  const empty = [productIds, categories, tags].every(
    (field) => field === undefined || field.length === 0,
  );
  return empty ? { tags: ["hero"] } : rule.selector;
}

/** How many pieces the rule aims at, where the rule names them; null for scoped rules. */
function targetCount(rule: Rule, view: DerivedView): number | null {
  if (rule.type === "lookOnMannequin") return 1;
  const selector = effectiveSelector(rule);
  if (selector === null) return null;
  return view.catalog.products.filter((p) => matchSelector(p, selector)).length;
}

/**
 * The solver warns once for all hero rules (on the first with a shortfall), so
 * a rule without an `unsatisfiable` warning can still have lost pieces: a
 * placed count below the rule's target counts as "partly".
 */
function statusOf(
  warnings: readonly Warning[],
  placedCount: number,
  target: number | null,
): RuleStatus {
  if (warnings.some((w) => w.kind === "unsatisfiable")) {
    return placedCount === 0 ? "failed" : "partly";
  }
  if (warnings.some((w) => w.kind === "zoneFallback")) return "adapted";
  return target !== null && placedCount > 0 && placedCount < target
    ? "partly"
    : "applied";
}

function joinNames(names: readonly string[]): string {
  const last = names.at(-1);
  if (names.length < 2 || last === undefined) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${last}`;
}

/** The zones the rule's pieces ended up in, named, in zone order of appearance. */
function placedZones(
  view: DerivedView,
  productIds: readonly string[],
  lookIds: readonly string[],
): readonly Zone[] {
  const zones = [
    ...productIds.map((id) => view.byProduct.get(id)?.slot.zone),
    ...lookIds.map((id) => view.byLook.get(id)?.slot.zone),
  ];
  return [...new Set(zones.filter((zone): zone is Zone => zone !== undefined))];
}

function detailOf(
  rule: Rule,
  status: RuleStatus,
  count: number,
  view: DerivedView,
  productIds: readonly string[],
  lookIds: readonly string[],
): string | null {
  if (status === "failed" || count === 0) return null;
  if (status === "partly") {
    const total = targetCount(rule, view);
    return total !== null && total > count
      ? `${String(count)} of ${pieces(total)}`
      : pieces(count);
  }
  const targeted =
    rule.type === "zonePlacement" || rule.type === "lookOnMannequin";
  if (status === "adapted" && targeted) {
    const zones = placedZones(view, productIds, lookIds);
    return `placed at the ${joinNames(zones.map((zone) => ZONE_NAMES[zone]))}`;
  }
  return pieces(count);
}

/**
 * One effect per rule, in guideline order (by span start, then rule order).
 * A rule's status: an `unsatisfiable` warning with no piece is "failed", with
 * some pieces "partly"; otherwise a `zoneFallback` warning is "adapted";
 * otherwise "applied", unless the rule names more pieces than it placed
 * (the solver warns about one hero rule only), which is "partly". The count covers the distinct products and looks whose
 * placement reasons cite the rule; a rule that places nothing (a cap) has none.
 */
export function ruleEffects(view: DerivedView): RuleEffect[] {
  return view.ruleSet.rules
    .map((rule, index) => ({ rule, index }))
    .sort(
      (a, b) => a.rule.source.start - b.rule.source.start || a.index - b.index,
    )
    .map(({ rule }) => {
      const cites = (reasons: readonly { ruleId: string }[]): boolean =>
        reasons.some((reason) => reason.ruleId === rule.id);
      const productIds: string[] = [];
      const lookIds: string[] = [];
      for (const { placement } of [
        ...view.byLook.values(),
        ...view.byProduct.values(),
      ]) {
        if (!cites(placement.reasons)) continue;
        if (placement.kind === "look") lookIds.push(placement.lookId);
        else productIds.push(placement.productId);
      }
      const warnings = view.result.warnings.filter(
        (w) => w.ruleId === rule.id && w.kind !== "capacity",
      );
      const status = statusOf(
        warnings,
        productIds.length + lookIds.length,
        targetCount(rule, view),
      );
      return {
        rule,
        label: ruleLabel(rule, view.catalog),
        status,
        statusLabel: STATUS_LABELS[status],
        detail: detailOf(
          rule,
          status,
          productIds.length + lookIds.length,
          view,
          productIds,
          lookIds,
        ),
        productIds,
        lookIds,
        warnings,
      };
    });
}
