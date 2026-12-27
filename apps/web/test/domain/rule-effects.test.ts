import {
  catalog,
  EXAMPLES,
  FORMATS,
  type Rule,
  type StoreFormatId,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { ruleEffects, type RuleEffect } from "../../src/domain/rule-effects.ts";
import { deriveFrom } from "../../src/state/derive.ts";

function effectsOf(
  formatId: StoreFormatId,
  exampleId: string,
): { effects: RuleEffect[]; byId: (id: string) => RuleEffect } {
  const example = EXAMPLES.find((e) => e.id === exampleId);
  if (!example) throw new Error(`no example ${exampleId}`);
  const view = deriveFrom(
    FORMATS[formatId],
    example.guideline,
    example.ruleSet,
    catalog,
  );
  const effects = ruleEffects(view);
  return {
    effects,
    byId: (id) => {
      const found = effects.find((e) => e.rule.id === id);
      if (!found) throw new Error(`no effect for ${id}`);
      return found;
    },
  };
}

/** Effects of hand-written rules over a short guideline, spans in the given order. */
function effectsOfRules(
  formatId: StoreFormatId,
  guideline: string,
  rules: readonly Rule[],
): RuleEffect[] {
  return ruleEffects(
    deriveFrom(
      FORMATS[formatId],
      guideline,
      { rules: [...rules], unsupported: [] },
      catalog,
    ),
  );
}

const span = (text: string, start: number) => ({
  text,
  start,
  end: start + text.length,
});

describe("ruleEffects", () => {
  it("gives one effect per rule in guideline order", () => {
    const { effects } = effectsOf("flagship", "colour-story");
    expect(effects.map((e) => e.rule.id)).toEqual(["r1", "r2", "r3", "r4"]);
    const starts = effects.map((e) => e.rule.source.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it("orders by span start even when the rules arrive in another order", () => {
    const guideline = "AAA BBB CCC";
    const effects = effectsOfRules("flagship", guideline, [
      {
        id: "late",
        source: span("CCC", 8),
        type: "maxPerFixture",
        scope: {},
        max: 5,
      },
      {
        id: "early",
        source: span("AAA", 0),
        type: "maxPerFixture",
        scope: {},
        max: 5,
      },
    ]);
    expect(effects.map((e) => e.rule.id)).toEqual(["early", "late"]);
  });

  it("covers all six rule types across the bundled examples", () => {
    const types = new Set(
      EXAMPLES.flatMap((example) =>
        ruleEffects(
          deriveFrom(
            FORMATS.flagship,
            example.guideline,
            example.ruleSet,
            catalog,
          ),
        ).map((e) => e.rule.type),
      ),
    );
    expect([...types].sort()).toEqual([
      "colorGradient",
      "groupByCategory",
      "heroAtEyeLevel",
      "lookOnMannequin",
      "maxPerFixture",
      "zonePlacement",
    ]);
  });

  it("applies a colour gradient to every piece on a row and counts them once", () => {
    const gradient = effectsOf("flagship", "colour-story").byId("r1");
    expect(gradient.status).toBe("applied");
    expect(gradient.statusLabel).toBe("Applied");
    expect(gradient.detail).toBe("10 pieces");
    expect(gradient.productIds).toHaveLength(10);
    expect(new Set(gradient.productIds).size).toBe(10);
    expect(gradient.lookIds).toEqual([]);
    expect(gradient.warnings).toEqual([]);
  });

  it("applies a hero rule to the pieces it moved to eye level", () => {
    const hero = effectsOf("flagship", "colour-story").byId("r2");
    expect(hero.status).toBe("applied");
    expect([...hero.productIds].sort()).toEqual([
      "coat-camel",
      "dress-black",
      "knit-cream",
    ]);
    expect(hero.detail).toBe("3 pieces");
  });

  it("cites a look through its own placement and counts it as one piece", () => {
    const look = effectsOf("flagship", "colour-story").byId("r3");
    expect(look.status).toBe("applied");
    expect(look.lookIds).toEqual(["look-city"]);
    expect(look.productIds).toEqual([]);
    expect(look.detail).toBe("1 piece");
  });

  it("shows no count for a rule that places nothing, such as a cap", () => {
    const cap = effectsOf("flagship", "colour-story").byId("r4");
    expect(cap.status).toBe("applied");
    expect(cap.productIds).toEqual([]);
    expect(cap.lookIds).toEqual([]);
    expect(cap.detail).toBeNull();
  });

  it("applies a zone placement rule to the products it assigned", () => {
    const zone = effectsOf("flagship", "category-story").byId("r1");
    expect(zone.rule.type).toBe("zonePlacement");
    expect(zone.status).toBe("applied");
    expect(zone.detail).toBe("3 pieces");
  });

  it("applies a group-by-category rule to every piece it ordered", () => {
    const group = effectsOf("flagship", "category-story").byId("r2");
    expect(group.rule.type).toBe("groupByCategory");
    expect(group.status).toBe("applied");
    expect(group.detail).toBe("10 pieces");
    expect(group.productIds).toHaveLength(10);
    expect(group.lookIds).toEqual([]);
  });

  it("is partly when a rule has an unsatisfiable warning and some pieces", () => {
    const hero = effectsOf("flagship", "category-story").byId("r4");
    expect(hero.status).toBe("partly");
    expect(hero.statusLabel).toBe("Partly");
    expect(hero.detail).toBe("2 of 3 pieces");
    expect(hero.productIds).toHaveLength(2);
    expect(hero.warnings.map((w) => w.kind)).toEqual(["unsatisfiable"]);
    expect(hero.warnings[0]?.message).toMatch(/eye-level|stays in/);
  });

  it("could not follow a rule with an unsatisfiable warning and no piece", () => {
    const zone = effectsOf("shop-in-shop", "category-story").byId("r3");
    expect(zone.status).toBe("failed");
    expect(zone.statusLabel).toBe("Couldn't follow");
    expect(zone.detail).toBeNull();
    expect(zone.productIds).toEqual([]);
    expect(zone.warnings.length).toBeGreaterThan(0);
  });

  it("is adapted when the zone fell back, and names where the look went", () => {
    const look = effectsOf("shop-in-shop", "colour-story").byId("r3");
    expect(look.status).toBe("adapted");
    expect(look.statusLabel).toBe("Adapted");
    expect(look.detail).toBe("placed at the entrance");
    expect(look.warnings.map((w) => w.kind)).toEqual(["zoneFallback"]);
  });

  it("names the substitute zone for an adapted zone placement rule", () => {
    const guideline = "Put the knits in the window.";
    const [effect] = effectsOfRules("shop-in-shop", guideline, [
      {
        id: "r1",
        source: span(guideline, 0),
        type: "zonePlacement",
        selector: { categories: ["knit"] },
        zone: "window",
      },
    ]);
    expect(effect?.status).toBe("adapted");
    expect(effect?.detail).toBe("placed at the entrance");
    expect([...(effect?.productIds ?? [])].sort()).toEqual([
      "knit-cream",
      "knit-navy",
    ]);
  });

  it("falls back to the count for an adapted scoped rule", () => {
    const guideline = "Sort the window light to dark.";
    const [effect] = effectsOfRules("shop-in-shop", guideline, [
      {
        id: "r1",
        source: span(guideline, 0),
        type: "colorGradient",
        scope: { zones: ["window"] },
        direction: "lightToDark",
      },
    ]);
    expect(effect?.status).toBe("adapted");
    expect(effect?.detail).toMatch(/^\d+ pieces?$/);
  });

  it("counts a hero rule with an empty selector against the hero tag", () => {
    const guideline = "Heroes at eye level.";
    const [effect] = effectsOfRules("flagship", guideline, [
      {
        id: "r1",
        source: span(guideline, 0),
        type: "heroAtEyeLevel",
        selector: {},
      },
    ]);
    expect(effect?.status).toBe("applied");
    expect(effect?.productIds).toHaveLength(3);
  });

  it("reports a later hero rule that lost pieces as partly, though the solver warned about the first only", () => {
    // 20 pieces, 14 eye-level slots in the shop-in-shop: the solver emits one
    // unsatisfiable warning, for the first hero rule with a shortfall.
    const products = Array.from({ length: 20 }, (_, i) => ({
      ...(catalog.products[i % catalog.products.length] ?? catalog.products[0]),
      id: `p${String(i)}`,
    }));
    const ids = (indexes: readonly number[]): string[] =>
      indexes.map((i) => `p${String(i)}`);
    const guideline = "AAAA BBBB";
    const view = deriveFrom(
      FORMATS["shop-in-shop"],
      guideline,
      {
        rules: [
          {
            id: "h1",
            source: span("AAAA", 0),
            type: "heroAtEyeLevel",
            selector: { productIds: ids([...Array(16).keys()]) },
          },
          {
            id: "h2",
            source: span("BBBB", 5),
            type: "heroAtEyeLevel",
            selector: { productIds: ids([0, 1, 16, 17]) },
          },
        ],
        unsupported: [],
      },
      { ...catalog, products } as typeof catalog,
    );
    const [first, second] = ruleEffects(view);
    expect(first?.warnings).toHaveLength(1);
    expect(first?.status).toBe("partly");
    expect(second?.warnings).toEqual([]);
    expect(second?.status).toBe("partly");
    expect(second?.statusLabel).toBe("Partly");
    expect(second?.detail).toBe("2 of 4 pieces");
  });

  it("keeps capacity warnings out of the rule effects", () => {
    const { effects } = effectsOf("shop-in-shop", "quiet-luxury");
    for (const effect of effects) {
      expect(effect.warnings.every((w) => w.kind !== "capacity")).toBe(true);
    }
  });

  it("labels every rule", () => {
    const { effects } = effectsOf("flagship", "colour-story");
    expect(effects[0]?.label).toBe(
      "Colour gradient from light to dark across the whole store",
    );
  });
});
