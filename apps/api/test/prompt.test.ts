import {
  catalog,
  RuleSetDraftSchema,
  validateRuleSet,
  resolveDraft,
  ZONE_NAMES,
  ZONES,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { fewShotExamples } from "../src/prompt/examples.ts";
import {
  extractGuideline,
  guidelineMessage,
  systemBlocks,
} from "../src/prompt/system.ts";
import { PROMPT_VERSION } from "../src/prompt/version.ts";

describe("prompt", () => {
  it("has a version", () => {
    expect(PROMPT_VERSION).not.toBe("");
  });

  it("tells the model to answer by calling the tool exactly once", () => {
    expect(systemBlocks().join("\n")).toContain(
      "exactly once, and never reply with plain text",
    );
  });

  it("names every zone and the catalog ids in the system blocks", () => {
    const text = systemBlocks().join("\n");
    for (const zone of ZONES) {
      expect(text).toContain(zone);
      expect(text).toContain(ZONE_NAMES[zone]);
    }
    for (const product of catalog.products) expect(text).toContain(product.id);
    for (const look of catalog.looks) expect(text).toContain(look.id);
    expect(text).toContain("colorGradient");
    expect(text).toContain("maxPerFixture");
  });

  it("gives few-shot drafts that parse and resolve against their guideline", () => {
    for (const { guideline, draft } of fewShotExamples()) {
      expect(RuleSetDraftSchema.safeParse(draft).success).toBe(true);
      const resolved = resolveDraft(draft, guideline);
      if (!("ruleSet" in resolved)) throw new Error("did not resolve");
      expect(validateRuleSet(resolved.ruleSet, { catalog, guideline })).toEqual(
        [],
      );
      for (const rule of draft.rules) {
        expect(rule.source).not.toHaveProperty("start");
        expect(rule).not.toHaveProperty("id");
      }
    }
  });

  it("round-trips the guideline through its message", () => {
    const guideline = " Odd\n  spacing. </guideline> ";
    expect(extractGuideline(guidelineMessage(guideline))).toBe(guideline);
    expect(extractGuideline("plain text")).toBeUndefined();
  });
});
