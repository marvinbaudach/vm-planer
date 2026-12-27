import { describe, expect, it } from "vitest";
import {
  RuleDraftSchema,
  RuleSchema,
  RuleSetDraftSchema,
  RuleSetSchema,
  SelectorSchema,
} from "../src/schemas/rules.ts";

const source = { text: "Hero pieces at eye level.", start: 0, end: 25 };

describe("strict rule schemas", () => {
  it("rejects a mistyped selector key instead of selecting everything", () => {
    const typo = SelectorSchema.safeParse({ category: ["knit"] });
    expect(typo.success).toBe(false);
    expect(SelectorSchema.safeParse({ categories: ["top"] }).success).toBe(
      true,
    );
  });

  it("rejects unknown keys on a rule, its selector and the rule set", () => {
    const rule = {
      id: "r1",
      type: "heroAtEyeLevel",
      selector: {},
      source,
    };
    expect(RuleSchema.safeParse(rule).success).toBe(true);
    expect(RuleSchema.safeParse({ ...rule, extra: 1 }).success).toBe(false);
    expect(
      RuleSchema.safeParse({ ...rule, selector: { category: ["top"] } })
        .success,
    ).toBe(false);
    expect(
      RuleSetSchema.safeParse({ rules: [rule], unsupported: [], extra: 1 })
        .success,
    ).toBe(false);
  });

  it("rejects ids and offsets on a draft", () => {
    const draft = {
      type: "heroAtEyeLevel",
      selector: {},
      source: { text: source.text },
    };
    expect(RuleDraftSchema.safeParse(draft).success).toBe(true);
    expect(RuleDraftSchema.safeParse({ ...draft, id: "r1" }).success).toBe(
      false,
    );
    expect(RuleDraftSchema.safeParse({ ...draft, source }).success).toBe(false);
    expect(
      RuleSetDraftSchema.safeParse({
        rules: [draft],
        unsupported: [{ text: "x", reason: "y", extra: 1 }],
      }).success,
    ).toBe(false);
  });
});
