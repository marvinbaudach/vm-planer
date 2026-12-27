import type { RuleSetDraft } from "@vm-planner/core";

export const HERO_SENTENCE = "Hero pieces at eye level.";

export const HERO_GUIDELINE = `Keep it calm. ${HERO_SENTENCE}`;

/** A draft with one rule quoting `HERO_SENTENCE`. */
export const heroDraft: RuleSetDraft = {
  rules: [
    {
      source: { text: HERO_SENTENCE },
      type: "heroAtEyeLevel",
      selector: { tags: ["hero"] },
    },
  ],
  unsupported: [{ text: "Keep it calm.", reason: "Not a placement rule." }],
};
