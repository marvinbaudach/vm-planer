import { describe, expect, it } from "vitest";
import { catalog } from "../src/data/catalog.ts";
import type { RuleSet } from "../src/schemas/rules.ts";
import { validateRuleSet } from "../src/validation.ts";
import { rules } from "./helpers/builders.ts";

const guideline = "Sentence r1Sentence r2Sentence r3";
const context = { catalog, guideline };
const paths = (ruleSet: unknown): string[] =>
  validateRuleSet(ruleSet, context).map((i) => i.path);

const valid: RuleSet = {
  rules: [rules.hero("r1", 0), rules.max("r2", 11, 2), rules.hero("r3", 22)],
  unsupported: [],
};

describe("validateRuleSet", () => {
  it("accepts a valid rule set", () => {
    expect(validateRuleSet(valid, context)).toEqual([]);
  });

  it("reports schema failures with a path and nothing else", () => {
    const bad = {
      rules: [{ ...rules.max("r1", 0, 2), max: 0 }],
      unsupported: [],
    };
    const issues = validateRuleSet(bad, context);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe("rules.0.max");
    expect(paths({ rules: "no", unsupported: [] })).toEqual(["rules"]);
    expect(paths(null)).toEqual([""]);
  });

  it("requires max to be an integer of at least 1", () => {
    for (const max of [0, -1, 1.5]) {
      const bad = {
        rules: [{ ...rules.max("r1", 0, 2), max }],
        unsupported: [],
      };
      expect(paths(bad), String(max)).toEqual(["rules.0.max"]);
    }
  });

  it("requires a non-empty category order without duplicates", () => {
    const empty = { rules: [rules.group("r1", 0, [])], unsupported: [] };
    expect(paths(empty)).toEqual(["rules.0.order"]);
    const dup = {
      rules: [rules.group("r1", 0, ["knit", "knit"])],
      unsupported: [],
    };
    expect(validateRuleSet(dup, context)).toEqual([
      { path: "rules.0.order", message: "Category order has duplicates." },
    ]);
  });

  it("rejects duplicate and reserved rule ids", () => {
    const set: RuleSet = {
      rules: [
        rules.hero("r1", 0),
        rules.hero("r1", 12),
        rules.hero("default-fill", 24),
      ],
      unsupported: [],
    };
    const issues = validateRuleSet(set, { catalog, guideline: "x".repeat(60) });
    expect(issues.map((i) => i.message)).toEqual(
      expect.arrayContaining([
        'Duplicate rule id "r1".',
        'Rule id "default-fill" is reserved.',
      ]),
    );
    const manual: RuleSet = {
      rules: [rules.hero("manual", 0)],
      unsupported: [],
    };
    expect(paths(manual)).toContain("rules.0.id");
  });

  it("rejects unknown product and look ids", () => {
    const set: RuleSet = {
      rules: [
        rules.hero("r1", 0, { productIds: ["ghost"] }),
        rules.zone(
          "r2",
          11,
          { productIds: ["coat-camel", "ghost2"] },
          "entrance",
        ),
        rules.look("r3", 22, "look-ghost", "window"),
      ],
      unsupported: [],
    };
    expect(
      validateRuleSet(set, context).map((i) => [i.path, i.message]),
    ).toEqual([
      ["rules.0.selector.productIds", 'Unknown product id "ghost".'],
      ["rules.1.selector.productIds", 'Unknown product id "ghost2".'],
      ["rules.2.lookId", 'Unknown look id "look-ghost".'],
    ]);
  });

  it("requires the span to be exact and inside the guideline", () => {
    const shifted: RuleSet = {
      rules: [
        {
          ...rules.hero("r1", 0),
          source: { text: "Sentence r1", start: 1, end: 12 },
        },
      ],
      unsupported: [],
    };
    expect(validateRuleSet(shifted, context)[0]?.message).toContain("is not");
    const beyond: RuleSet = {
      rules: [
        {
          ...rules.hero("r1", 0),
          source: { text: "Sentence r1", start: 30, end: 41 },
        },
      ],
      unsupported: [],
    };
    expect(validateRuleSet(beyond, context)[0]?.message).toContain(
      "outside the guideline",
    );
    const reversed: RuleSet = {
      rules: [
        {
          ...rules.hero("r1", 0),
          source: { text: "Sentence r1", start: 5, end: 5 },
        },
      ],
      unsupported: [],
    };
    expect(paths(reversed)).toContain("rules.0.source");
  });

  it("requires every unsupported text to occur in the guideline", () => {
    const set: RuleSet = {
      rules: [],
      unsupported: [
        { text: "Sentence r2", reason: "x" },
        { text: "Nowhere", reason: "y" },
      ],
    };
    expect(validateRuleSet(set, context)).toEqual([
      {
        path: "unsupported.1.text",
        message: '"Nowhere" does not occur in the guideline.',
      },
    ]);
  });
});
