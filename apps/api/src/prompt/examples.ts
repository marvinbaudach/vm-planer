import { EXAMPLES, RuleDraftSchema, type RuleSetDraft } from "@vm-planner/core";

export type FewShotExample = {
  guideline: string;
  draft: RuleSetDraft;
};

/** The bundled examples as model output: ids and offsets stripped. */
export function fewShotExamples(): FewShotExample[] {
  return EXAMPLES.map((example) => ({
    guideline: example.guideline,
    draft: {
      rules: example.ruleSet.rules.map((rule) =>
        RuleDraftSchema.parse({
          ...Object.fromEntries(
            Object.entries(rule).filter(([key]) => key !== "id"),
          ),
          source: { text: rule.source.text },
        }),
      ),
      unsupported: example.ruleSet.unsupported.map((entry) => ({ ...entry })),
    },
  }));
}
