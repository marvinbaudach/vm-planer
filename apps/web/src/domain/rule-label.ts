import { ZONE_NAMES, type Catalog, type Rule } from "@vm-planner/core";
import { categoryLabel, scopeLabel, selectorLabel } from "./selector-label.ts";

/** A human-readable one-line label per rule (British English). */
export function ruleLabel(rule: Rule, catalog: Catalog): string {
  switch (rule.type) {
    case "colorGradient": {
      const direction =
        rule.direction === "lightToDark" ? "light to dark" : "dark to light";
      return `Colour gradient from ${direction} ${scopeLabel(rule.scope)}`;
    }
    case "groupByCategory":
      return `Group by category (${rule.order.map(categoryLabel).join(", ")}) ${scopeLabel(rule.scope)}`;
    case "heroAtEyeLevel":
      return `Eye level for ${selectorLabel(rule.selector, catalog)}`;
    case "zonePlacement":
      return `Place ${selectorLabel(rule.selector, catalog)} in the ${ZONE_NAMES[rule.zone]}`;
    case "lookOnMannequin": {
      const name =
        catalog.looks.find((look) => look.id === rule.lookId)?.name ??
        rule.lookId;
      return `Dress the ${ZONE_NAMES[rule.zone]} mannequin in the look ‘${name}’`;
    }
    case "maxPerFixture": {
      const pieces = rule.max === 1 ? "piece" : "pieces";
      return `At most ${String(rule.max)} ${pieces} per fixture ${scopeLabel(rule.scope)}`;
    }
  }
}
