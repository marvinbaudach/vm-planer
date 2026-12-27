import { describe, expect, it } from "vitest";
import { catalog } from "../src/data/catalog.ts";
import { resolveDraft, ruleSetDraftJsonSchema } from "../src/draft.ts";
import { EXAMPLES } from "../src/examples/index.ts";
import {
  RuleDraftSchema,
  RuleSetDraftSchema,
  type RuleSet,
  type RuleSetDraft,
} from "../src/schemas/rules.ts";
import { validateRuleSet } from "../src/validation.ts";

/** What a model would return: no ids, quotes only. */
function toDraft(ruleSet: RuleSet): RuleSetDraft {
  // The draft schema is strict, so ids and offsets are omitted explicitly.
  return {
    rules: ruleSet.rules.map((rule) =>
      RuleDraftSchema.parse({
        ...Object.fromEntries(
          Object.entries(rule).filter(([key]) => key !== "id"),
        ),
        source: { text: rule.source.text },
      }),
    ),
    unsupported: ruleSet.unsupported,
  };
}

describe("resolveDraft", () => {
  it.each(EXAMPLES)(
    "round-trips $id with ids and spans stripped",
    (example) => {
      const draft = toDraft(example.ruleSet);
      expect(RuleSetDraftSchema.parse(draft)).toEqual(draft);
      expect(JSON.stringify(draft)).not.toContain('"start"');
      expect(resolveDraft(draft, example.guideline)).toEqual({
        ruleSet: example.ruleSet,
      });
    },
  );

  it("resolves into a rule set that passes validation", () => {
    const [example] = EXAMPLES;
    if (!example) throw new Error("no example");
    const resolved = resolveDraft(toDraft(example.ruleSet), example.guideline);
    expect("ruleSet" in resolved).toBe(true);
    if ("ruleSet" in resolved) {
      expect(
        validateRuleSet(resolved.ruleSet, {
          catalog,
          guideline: example.guideline,
        }),
      ).toEqual([]);
    }
  });

  it("assigns ids r1..rn in span order, not in draft order", () => {
    const guideline = "First sentence. Second sentence.";
    const draft: RuleSetDraft = {
      rules: [
        {
          type: "maxPerFixture",
          scope: {},
          max: 2,
          source: { text: "Second sentence." },
        },
        {
          type: "colorGradient",
          scope: {},
          direction: "lightToDark",
          source: { text: "First sentence." },
        },
      ],
      unsupported: [],
    };
    const resolved = resolveDraft(draft, guideline);
    if (!("ruleSet" in resolved)) throw new Error("expected a rule set");
    expect(
      resolved.ruleSet.rules.map((r) => [
        r.id,
        r.type,
        r.source.start,
        r.source.end,
      ]),
    ).toEqual([
      ["r1", "colorGradient", 0, 15],
      ["r2", "maxPerFixture", 16, 32],
    ]);
  });

  it("uses the first exact occurrence and keeps draft order on a tie", () => {
    const guideline = "Repeat. Repeat.";
    const draft: RuleSetDraft = {
      rules: [
        {
          type: "maxPerFixture",
          scope: {},
          max: 2,
          source: { text: "Repeat." },
        },
        { type: "heroAtEyeLevel", selector: {}, source: { text: "Repeat." } },
      ],
      unsupported: [],
    };
    const resolved = resolveDraft(draft, guideline);
    if (!("ruleSet" in resolved)) throw new Error("expected a rule set");
    expect(
      resolved.ruleSet.rules.map((r) => [r.id, r.type, r.source.start]),
    ).toEqual([
      ["r1", "maxPerFixture", 0],
      ["r2", "heroAtEyeLevel", 0],
    ]);
  });

  it("returns an issue for every quote that is not in the guideline", () => {
    const draft: RuleSetDraft = {
      rules: [
        { type: "heroAtEyeLevel", selector: {}, source: { text: "Present" } },
        {
          type: "heroAtEyeLevel",
          selector: {},
          source: { text: "Missing one" },
        },
        {
          type: "maxPerFixture",
          scope: {},
          max: 1,
          source: { text: "Missing two" },
        },
      ],
      unsupported: [],
    };
    expect(resolveDraft(draft, "Present only.")).toEqual({
      issues: [
        {
          path: "rules.1.source.text",
          message: '"Missing one" does not occur in the guideline.',
        },
        {
          path: "rules.2.source.text",
          message: '"Missing two" does not occur in the guideline.',
        },
      ],
    });
  });
});

describe("resolveDraft unsupported sentences", () => {
  const rule = {
    type: "heroAtEyeLevel",
    selector: {},
    source: { text: "Present" },
  } as const;

  it("returns an issue for an unsupported text that is not in the guideline", () => {
    const draft: RuleSetDraft = {
      rules: [rule],
      unsupported: [
        { text: "Present", reason: "ok" },
        { text: "Invented", reason: "made up" },
      ],
    };
    expect(resolveDraft(draft, "Present only.")).toEqual({
      issues: [
        {
          path: "unsupported.1.text",
          message: '"Invented" does not occur in the guideline.',
        },
      ],
    });
  });

  it("reports rule and unsupported issues together", () => {
    const draft: RuleSetDraft = {
      rules: [{ ...rule, source: { text: "Gone" } }],
      unsupported: [{ text: "Also gone", reason: "x" }],
    };
    const result = resolveDraft(draft, "Present only.");
    expect("issues" in result && result.issues.map((i) => i.path)).toEqual([
      "rules.0.source.text",
      "unsupported.0.text",
    ]);
  });
});

describe("ruleSetDraftJsonSchema", () => {
  it("describes rules without ids or offsets", () => {
    const schema = JSON.stringify(ruleSetDraftJsonSchema());
    expect(schema).toContain("colorGradient");
    expect(schema).toContain("lookOnMannequin");
    expect(schema).not.toContain('"start"');
    expect(schema).not.toContain('"end"');
    expect(schema).not.toContain('"id"');
  });

  it("forbids additional properties, matching what the parser enforces", () => {
    const schema = ruleSetDraftJsonSchema();
    expect(schema.additionalProperties).toBe(false);
    expect(JSON.stringify(schema)).not.toContain('"additionalProperties":true');
  });

  it("is an object schema with rules and unsupported", () => {
    const schema = ruleSetDraftJsonSchema();
    expect(schema.type).toBe("object");
    expect(Object.keys(schema.properties ?? {})).toEqual([
      "rules",
      "unsupported",
    ]);
  });
});
