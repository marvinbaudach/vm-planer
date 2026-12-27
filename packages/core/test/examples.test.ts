import { describe, expect, it } from "vitest";
import { catalog } from "../src/data/catalog.ts";
import { FORMATS } from "../src/data/formats/index.ts";
import { EXAMPLES, spanOf } from "../src/examples/index.ts";
import { RuleSetSchema } from "../src/schemas/rules.ts";
import { solve } from "../src/solver/solve.ts";
import { validateRuleSet } from "../src/validation.ts";

const formats = Object.values(FORMATS);

describe("example guidelines", () => {
  it("are the three planned examples with the spec wording", () => {
    expect(EXAMPLES.map((e) => e.id)).toEqual([
      "colour-story",
      "category-story",
      "quiet-luxury",
    ]);
    expect(EXAMPLES.map((e) => e.title)).toEqual([
      "Colour story",
      "Category story",
      "Quiet luxury",
    ]);
    expect(EXAMPLES[0]?.guideline).toBe(
      "Hang everything as a colour gradient from light to dark. Hero pieces at eye level. Dress the window mannequin in a complete look. No more than 6 pieces per rail.",
    );
  });

  it.each(EXAMPLES)(
    "$id is schema-valid and passes validateRuleSet",
    (example) => {
      expect(RuleSetSchema.parse(example.ruleSet)).toEqual(example.ruleSet);
      expect(
        validateRuleSet(example.ruleSet, {
          catalog,
          guideline: example.guideline,
        }),
      ).toEqual([]);
    },
  );

  it.each(EXAMPLES)("$id uses ids r1..rn in span order", (example) => {
    const { rules } = example.ruleSet;
    expect(rules.map((r) => r.id)).toEqual(
      rules.map((_, i) => `r${String(i + 1)}`),
    );
    const starts = rules.map((r) => r.source.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it.each(EXAMPLES)(
    "$id shows a fallback, an unsatisfiable rule or an unsupported sentence in some format",
    (example) => {
      const warned = formats.some((format) =>
        solve(example.ruleSet, format, catalog).warnings.some(
          (w) => w.kind === "zoneFallback" || w.kind === "unsatisfiable",
        ),
      );
      expect(warned || example.ruleSet.unsupported.length > 0).toBe(true);
    },
  );

  it.each(formats)("the three examples place differently in $id", (format) => {
    const arrangements = EXAMPLES.map((e) =>
      JSON.stringify(
        solve(e.ruleSet, format, catalog).placements.map((p) => [
          p.slotId,
          p.kind === "product" ? p.productId : p.lookId,
        ]),
      ),
    );
    expect(new Set(arrangements).size).toBe(3);
  });

  it("lists the planned unsupported sentences", () => {
    expect(EXAMPLES[0]?.ruleSet.unsupported).toEqual([
      {
        text: "Hang everything",
        reason:
          "The presentation mode (hanging or folded) cannot be set by a rule yet.",
      },
    ]);
    expect(EXAMPLES[1]?.ruleSet.unsupported).toEqual([]);
    expect(EXAMPLES[2]?.ruleSet.unsupported[0]?.text).toBe(
      "Few pieces, generous spacing",
    );
  });

  it("shows the planned fallback and conflict behaviour of the shop-in-shop", () => {
    const [colour, category] = EXAMPLES;
    const shop = FORMATS["shop-in-shop"];
    const kinds = (e: typeof colour) =>
      e ? solve(e.ruleSet, shop, catalog).warnings.map((w) => w.kind) : [];
    // The shop-in-shop has one mannequin, so two looks are reported as not shown.
    expect(kinds(colour)).toEqual(["zoneFallback", "capacity", "capacity"]);
    expect(kinds(category)).toEqual(["unsatisfiable", "capacity", "capacity"]);
  });
});

describe("spanOf", () => {
  it("returns the span of the first occurrence", () => {
    expect(spanOf("ab ab", "ab")).toEqual({ text: "ab", start: 0, end: 2 });
    expect(spanOf("xx ab", "ab")).toEqual({ text: "ab", start: 3, end: 5 });
  });

  it("throws when the text is absent", () => {
    expect(() => spanOf("abc", "zzz")).toThrow(/does not occur/);
  });
});
