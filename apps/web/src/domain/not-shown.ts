import type { Warning } from "@vm-planner/core";

/**
 * The warnings that belong to no rule card: capacity messages ("No free slot
 * left for ..."). Every other warning names its rule and shows under its card.
 */
export function notShownWarnings(warnings: readonly Warning[]): Warning[] {
  return warnings.filter(
    (warning) => warning.kind === "capacity" && warning.ruleId === undefined,
  );
}
