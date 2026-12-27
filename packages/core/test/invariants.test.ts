import { describe, expect, it } from "vitest";
import { deriveSlots } from "../src/slots.ts";
import type { RuleOf } from "../src/schemas/rules.ts";
import { SolveResultSchema } from "../src/schemas/solution.ts";
import { solve } from "../src/solver/solve.ts";
import { CASES } from "./helpers/cases.ts";

describe.each(CASES)("invariants: $label", (c) => {
  const result = solve(c.ruleSet, c.format, c.catalog);
  const slots = new Map(deriveSlots(c.format).map((s) => [s.id, s]));
  const products = new Map(c.catalog.products.map((p) => [p.id, p]));

  it("returns schema-valid output sorted by slot id", () => {
    expect(SolveResultSchema.parse(result)).toEqual(result);
    const ids = result.placements.map((p) => p.slotId);
    expect(ids).toEqual([...ids].sort());
  });

  it("uses no slot twice, and every slot exists", () => {
    const ids = result.placements.map((p) => p.slotId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(slots.has(id), id).toBe(true);
  });

  it("places each product at most once and each look at most once", () => {
    const productIds = result.placements.flatMap((p) =>
      p.kind === "product" ? [p.productId] : [],
    );
    const lookIds = result.placements.flatMap((p) =>
      p.kind === "look" ? [p.lookId] : [],
    );
    expect(new Set(productIds).size).toBe(productIds.length);
    expect(new Set(lookIds).size).toBe(lookIds.length);
  });

  it("matches the slot kind to the presentation", () => {
    for (const p of result.placements) {
      const slot = slots.get(p.slotId);
      if (p.kind === "look") {
        expect(slot?.kind, p.lookId).toBe("mannequin");
      } else {
        const presentations: readonly string[] =
          products.get(p.productId)?.presentations ?? [];
        expect(presentations, p.productId).toContain(slot?.kind);
      }
    }
  });

  it("holds the caps of the earliest rule covering each fixture", () => {
    const capRules = [...c.ruleSet.rules]
      .filter((r): r is RuleOf<"maxPerFixture"> => r.type === "maxPerFixture")
      .sort((a, b) => a.source.start - b.source.start);
    const fixtureZone = new Map(c.format.fixtures.map((f) => [f.id, f.zone]));
    const counts = new Map<string, number>();
    for (const p of result.placements) {
      if (p.kind !== "product") continue;
      const fixtureId = slots.get(p.slotId)?.fixtureId ?? "";
      counts.set(fixtureId, (counts.get(fixtureId) ?? 0) + 1);
    }
    for (const [fixtureId, count] of counts) {
      const zone = fixtureZone.get(fixtureId);
      const cap = capRules.find(
        (r) => !r.scope.zones?.length || (zone && r.scope.zones.includes(zone)),
      );
      if (cap) expect(count, fixtureId).toBeLessThanOrEqual(cap.max);
    }
  });

  it("gives every placement at least one reason", () => {
    for (const p of result.placements) {
      expect(p.reasons.length, p.slotId).toBeGreaterThan(0);
      for (const reason of p.reasons)
        expect(reason.text.length).toBeGreaterThan(0);
    }
  });

  it("only warns about rules that exist", () => {
    const ids = new Set(c.ruleSet.rules.map((r) => r.id));
    for (const w of result.warnings) {
      if (w.ruleId !== undefined)
        expect(ids.has(w.ruleId), w.message).toBe(true);
    }
  });

  it("never drops a product or a look silently", () => {
    const shown = new Set(
      result.placements.map((p) =>
        p.kind === "product" ? p.productId : p.lookId,
      ),
    );
    const missing = [...c.catalog.products, ...c.catalog.looks].filter(
      (item) => !shown.has(item.id),
    );
    const capacity = result.warnings.filter((w) => w.kind === "capacity");
    expect(capacity).toHaveLength(missing.length);
    for (const item of missing) {
      expect(capacity.some((w) => w.message.includes(item.name))).toBe(true);
    }
  });
});
