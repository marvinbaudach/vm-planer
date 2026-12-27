import { catalog } from "../../src/data/catalog.ts";
import { FORMATS } from "../../src/data/formats/index.ts";
import { EXAMPLES } from "../../src/examples/index.ts";
import type { Catalog } from "../../src/schemas/catalog.ts";
import type { StoreFormat } from "../../src/schemas/format.ts";
import type { RuleSet } from "../../src/schemas/rules.ts";
import { ruleSet, rules } from "./builders.ts";

export type Case = {
  label: string;
  format: StoreFormat;
  ruleSet: RuleSet;
  catalog: Catalog;
};

/**
 * Rule sets that stress conflicts and fallbacks on the real catalog. Every
 * rule has its own `start`, so no two rules of one type tie.
 */
export const EXTRA_RULE_SETS: Record<string, RuleSet> = {
  conflicts: ruleSet(
    rules.zone("r1", 0, { productIds: ["coat-camel"] }, "entrance"),
    rules.zone(
      "r2",
      10,
      { productIds: ["coat-camel", "top-sand"] },
      "wall-back",
    ),
    rules.gradient("r3", 20, "lightToDark"),
    rules.gradient("r4", 30, "darkToLight", ["wall-back"]),
    rules.group("r5", 40, ["knit"]),
    rules.group("r6", 50, ["top"], ["entrance"]),
    rules.max("r7", 60, 3),
    rules.max("r8", 70, 5, ["center"]),
    rules.look("r9", 80, "look-city", "window"),
    rules.look("r10", 90, "look-city", "entrance"),
    rules.hero("r11", 100),
  ),
  fallbacks: ruleSet(
    rules.look("r1", 0, "look-evening", "window"),
    rules.zone("r2", 10, { categories: ["knit"] }, "window"),
    rules.zone("r3", 20, { categories: ["outerwear"] }, "wall-left"),
    rules.gradient("r4", 30, "lightToDark", ["window", "wall-right"]),
    rules.max("r5", 40, 2, ["center"]),
    rules.hero("r6", 50, { categories: ["trousers"] }),
    rules.zone("r7", 60, { categories: ["dress"] }, "center"),
  ),
  tight: ruleSet(
    rules.max("r1", 0, 1),
    rules.zone("r2", 10, {}, "entrance"),
    rules.hero("r3", 20, {}),
    rules.group("r4", 30, ["dress", "trousers"]),
    rules.gradient("r5", 40, "darkToLight"),
  ),
};

/** 3 formats x 3 examples, plus 3 extra rule sets on every format. */
export const CASES: Case[] = Object.values(FORMATS).flatMap((format) => [
  ...EXAMPLES.map((example) => ({
    label: `${format.id} / ${example.id}`,
    format,
    ruleSet: example.ruleSet,
    catalog,
  })),
  ...Object.entries(EXTRA_RULE_SETS).map(([name, set]) => ({
    label: `${format.id} / extra ${name}`,
    format,
    ruleSet: set,
    catalog,
  })),
]);
