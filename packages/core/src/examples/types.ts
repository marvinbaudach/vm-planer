import type { RuleSet } from "../schemas/rules.ts";

/** An example guideline with its pre-translated rules. */
export type Example = {
  id: string;
  title: string;
  guideline: string;
  ruleSet: RuleSet;
};
