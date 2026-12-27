import { z } from "zod";
import {
  RuleSetDraftSchema,
  type Rule,
  type RuleDraft,
  type RuleSet,
  type RuleSetDraft,
} from "./schemas/rules.ts";
import type { Issue } from "./validation.ts";

/** JSON Schema of the LLM-facing draft: rules without ids, `source.text` only. */
export function ruleSetDraftJsonSchema(): z.core.JSONSchema.BaseSchema {
  return z.toJSONSchema(RuleSetDraftSchema);
}

type Located = { draft: RuleDraft; index: number; start: number };

/**
 * Turns a model draft into a rule set: each span is the first exact
 * occurrence of the quoted text, ids are `r1..rn` in span order. A quote that
 * is not in the guideline, in a rule or in an unsupported sentence, produces
 * an issue and no rule set. Spans are UTF-16 code-unit offsets, so `guideline`
 * must be exactly the string the model was shown.
 */
export function resolveDraft(
  draft: RuleSetDraft,
  guideline: string,
): { ruleSet: RuleSet } | { issues: Issue[] } {
  const located: Located[] = [];
  const issues: Issue[] = [];
  draft.rules.forEach((rule, index) => {
    const start = guideline.indexOf(rule.source.text);
    if (start < 0) {
      issues.push({
        path: `rules.${String(index)}.source.text`,
        message: `"${rule.source.text}" does not occur in the guideline.`,
      });
    } else {
      located.push({ draft: rule, index, start });
    }
  });
  draft.unsupported.forEach((entry, index) => {
    if (!guideline.includes(entry.text)) {
      issues.push({
        path: `unsupported.${String(index)}.text`,
        message: `"${entry.text}" does not occur in the guideline.`,
      });
    }
  });
  if (issues.length > 0) return { issues };

  const rules = located
    .sort((a, b) => a.start - b.start || a.index - b.index)
    .map(({ draft: rule, start }, i): Rule => ({
      ...rule,
      id: `r${String(i + 1)}`,
      source: {
        text: rule.source.text,
        start,
        end: start + rule.source.text.length,
      },
    }));
  return { ruleSet: { rules, unsupported: [...draft.unsupported] } };
}
