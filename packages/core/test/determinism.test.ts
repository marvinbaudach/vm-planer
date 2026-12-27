import { describe, expect, it } from "vitest";
import { solve } from "../src/solver/solve.ts";
import { CASES } from "./helpers/cases.ts";
import { clone, deepFreeze, shuffled } from "./helpers/builders.ts";

describe.each(CASES)("determinism: $label", (c) => {
  const baseline = solve(c.ruleSet, c.format, c.catalog);

  it("gives deep-equal output on two runs", () => {
    expect(solve(c.ruleSet, c.format, c.catalog)).toEqual(baseline);
  });

  it.each([1, 2, 3])(
    "is unchanged when products, looks, fixtures and rules are shuffled (seed %s)",
    (seed) => {
      const result = solve(
        { ...c.ruleSet, rules: shuffled(c.ruleSet.rules, seed) },
        { ...c.format, fixtures: shuffled(c.format.fixtures, seed + 10) },
        {
          ...c.catalog,
          products: shuffled(c.catalog.products, seed + 20),
          looks: shuffled(c.catalog.looks, seed + 30),
        },
      );
      expect(result).toEqual(baseline);
    },
  );

  it("does not mutate deep-frozen inputs", () => {
    const frozen = deepFreeze(clone(c));
    expect(solve(frozen.ruleSet, frozen.format, frozen.catalog)).toEqual(
      baseline,
    );
  });
});

describe("shuffled", () => {
  it("is a deterministic permutation", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(shuffled(items, 7)).toEqual(shuffled(items, 7));
    expect([...shuffled(items, 7)].sort()).toEqual(items);
    expect(shuffled(items, 7)).not.toEqual(items);
  });
});
