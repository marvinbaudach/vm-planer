import { describe, expect, it } from "vitest";
import { solve } from "../src/solver/solve.ts";
import {
  makeCatalog,
  makeFormat,
  messages,
  placementOf,
  product,
  railIn,
  reasonIds,
  ruleSet,
  rules,
  shelfIn,
  slotOf,
  tableIn,
} from "./helpers/builders.ts";
import type { Category } from "../src/vocab.ts";

const order = (
  format: ReturnType<typeof makeFormat>,
  result: ReturnType<typeof solve>,
  ids: string[],
) => ids.map((id) => slotOf(format, result, id)?.order);

describe("spreading within a row", () => {
  it.each([
    [2, 8, [2, 6]],
    [3, 9, [1, 4, 7]],
    [4, 8, [1, 3, 5, 7]],
    [8, 8, [0, 1, 2, 3, 4, 5, 6, 7]],
    [1, 8, [4]],
  ])("%s pieces on %s slots land on orders %j", (k, n, expected) => {
    const format = makeFormat([railIn("r", "center", { slots: n })]);
    const ids = Array.from({ length: k }, (_, i) => `p${String(i)}`);
    const result = solve(
      ruleSet(),
      format,
      makeCatalog(ids.map((id) => product(id))),
    );
    expect(order(format, result, ids)).toEqual(expected);
  });

  it("never moves a piece out of its row", () => {
    const format = makeFormat([
      railIn("a", "center", { slots: 6 }),
      railIn("b", "center", { slots: 6 }),
    ]);
    const ids = ["p0", "p1", "p2", "p3", "p4"];
    const catalog = makeCatalog(
      ids.map((id, i) => product(id, { lightness: i * 10 })),
    );
    const plain = solve(ruleSet(), format, catalog);
    const sorted = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark")),
      format,
      catalog,
    );
    for (const id of ids) {
      expect(slotOf(format, sorted, id)?.row).toBe(
        slotOf(format, plain, id)?.row,
      );
    }
  });
});

describe("colorGradient", () => {
  const ids = ["a", "b", "c", "d"];
  const lightness: Record<string, number> = { a: 30, b: 90, c: 10, d: 60 };
  const catalog = makeCatalog(
    ids.map((id) => product(id, { lightness: lightness[id] })),
  );
  const format = makeFormat([railIn("r", "center", { slots: 8 })]);

  it("sorts light to dark with the lightest first", () => {
    const result = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark")),
      format,
      catalog,
    );
    expect(order(format, result, ["b", "d", "a", "c"])).toEqual([1, 3, 5, 7]);
    expect(placementOf(result, "b")?.reasons.at(-1)).toEqual({
      ruleId: "r1",
      text: 'Sorted light to dark on this rail ("Sentence r1").',
    });
  });

  it("sorts dark to light with the darkest first", () => {
    const result = solve(
      ruleSet(rules.gradient("r1", 0, "darkToLight")),
      format,
      catalog,
    );
    expect(order(format, result, ["c", "a", "d", "b"])).toEqual([1, 3, 5, 7]);
    expect(placementOf(result, "c")?.reasons.at(-1)?.text).toContain(
      "dark to light",
    );
  });

  it("breaks lightness ties by product id", () => {
    const ties = makeCatalog(
      ["y", "x"].map((id) => product(id, { lightness: 50 })),
    );
    const result = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark")),
      format,
      ties,
    );
    expect(order(format, result, ["x", "y"])).toEqual([2, 6]);
  });

  it("names the fixture type in the reason", () => {
    const shelf = makeFormat([shelfIn("s", "center", [125])]);
    const folded = makeCatalog(
      ["a", "b"].map((id) => product(id, { presentations: ["folded"] })),
    );
    const onShelf = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark")),
      shelf,
      folded,
    );
    expect(placementOf(onShelf, "a")?.reasons.at(-1)?.text).toContain(
      "on this shelf",
    );
    const tbl = makeFormat([tableIn("t", "center")]);
    const onTable = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark")),
      tbl,
      folded,
    );
    expect(placementOf(onTable, "a")?.reasons.at(-1)?.text).toContain(
      "on this table",
    );
  });

  it("adds the reason even to a row with a single piece", () => {
    const result = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark")),
      format,
      makeCatalog([product("only")]),
    );
    expect(reasonIds(result, "only")).toEqual(["default-fill", "r1"]);
  });

  it("applies only to the zones in its scope", () => {
    const two = makeFormat([
      railIn("in-scope", "entrance", { slots: 4 }),
      railIn("out", "wall-back", { slots: 4 }),
    ]);
    const cat = makeCatalog(
      ["a", "b", "c", "d"].map((id) =>
        product(id, { lightness: lightness[id] }),
      ),
    );
    const result = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark", ["entrance"])),
      two,
      cat,
    );
    // Balanced default fill puts two pieces on each rail.
    const inScope = result.placements.filter((p) =>
      p.slotId.startsWith("in-scope"),
    );
    const outScope = result.placements.filter((p) =>
      p.slotId.startsWith("out"),
    );
    expect(inScope.every((p) => p.reasons.some((r) => r.ruleId === "r1"))).toBe(
      true,
    );
    expect(outScope.some((p) => p.reasons.some((r) => r.ruleId === "r1"))).toBe(
      false,
    );
  });

  it("applies a scope zone's fallback with a warning", () => {
    const f = makeFormat([railIn("ent", "entrance", { slots: 4 })]);
    const result = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark", ["window"])),
      f,
      catalog,
    );
    expect(result.warnings).toEqual([
      {
        ruleId: "r1",
        kind: "zoneFallback",
        message:
          "No window in this format; ‘Sentence r1’ was applied to the entrance instead.",
      },
    ]);
    expect(order(f, result, ["b", "d", "a", "c"])).toEqual([0, 1, 2, 3]);
  });

  it("is unsatisfiable when no scope zone can be resolved", () => {
    const f = makeFormat([railIn("ent", "entrance", { slots: 4 })]);
    const result = solve(
      ruleSet(rules.gradient("r1", 0, "lightToDark", ["center"])),
      f,
      catalog,
    );
    expect(result.warnings.map((w) => w.kind)).toEqual([
      "unsatisfiable",
      "unsatisfiable",
    ]);
    expect(messages(result)[1]).toContain("none of its zones exist");
    expect(reasonIds(result, "a")).toEqual(["default-fill"]);
  });

  it("lets the earlier rule win on a conflict", () => {
    const result = solve(
      ruleSet(
        rules.gradient("r2", 10, "darkToLight"),
        rules.gradient("r1", 0, "lightToDark"),
      ),
      format,
      catalog,
    );
    expect(order(format, result, ["b", "d", "a", "c"])).toEqual([1, 3, 5, 7]);
    expect(result.warnings).toEqual([
      {
        ruleId: "r2",
        kind: "unsatisfiable",
        message:
          "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins.",
      },
    ]);
  });

  it("lets a later conflicting rule apply where the earlier one does not reach", () => {
    const two = makeFormat([
      railIn("ent", "entrance", { slots: 2 }),
      railIn("back", "wall-back", { slots: 2 }),
    ]);
    const cat = makeCatalog(
      ["a", "b", "c", "d"].map((id) =>
        product(id, { lightness: lightness[id] }),
      ),
    );
    const result = solve(
      ruleSet(
        rules.gradient("r1", 0, "lightToDark", ["entrance"]),
        rules.gradient("r2", 10, "darkToLight"),
      ),
      two,
      cat,
    );
    expect(result.warnings.map((w) => w.ruleId)).toEqual(["r2"]);
    const rulesOn = (fixture: string) =>
      result.placements
        .filter((p) => p.slotId.startsWith(fixture))
        .flatMap((p) => p.reasons.map((r) => r.ruleId))
        .filter((id) => id.startsWith("r"));
    expect(new Set(rulesOn("ent"))).toEqual(new Set(["r1"]));
    expect(new Set(rulesOn("back"))).toEqual(new Set(["r2"]));
  });

  it("does not treat an identical repeat or disjoint scopes as a conflict", () => {
    const two = makeFormat([
      railIn("ent", "entrance"),
      railIn("back", "wall-back"),
    ]);
    const result = solve(
      ruleSet(
        rules.gradient("r1", 0, "lightToDark"),
        rules.gradient("r2", 10, "lightToDark"),
        rules.gradient("r3", 20, "darkToLight", []),
      ),
      two,
      catalog,
    );
    expect(result.warnings.map((w) => w.ruleId)).toEqual(["r3"]);
    const disjoint = solve(
      ruleSet(
        rules.gradient("r1", 0, "lightToDark", ["entrance"]),
        rules.gradient("r2", 10, "darkToLight", ["wall-back"]),
      ),
      two,
      catalog,
    );
    expect(disjoint.warnings).toEqual([]);
  });
});

describe("groupByCategory", () => {
  const categories: Record<string, Category> = {
    coat: "outerwear",
    knit: "knit",
    shirt: "top",
    trou: "trousers",
    dress: "dress",
  };
  const ids = Object.keys(categories);
  const catalog = makeCatalog(
    ids.map((id) =>
      product(id, {
        category: categories[id],
        lightness: ids.indexOf(id) * 10,
      }),
    ),
  );
  const format = makeFormat([railIn("r", "center", { slots: 10 })]);

  const rowOrder = (result: ReturnType<typeof solve>) =>
    result.placements
      .map((p) => (p.kind === "product" ? p.productId : ""))
      .filter(Boolean)
      .sort(
        (a, b) =>
          (slotOf(format, result, a)?.order ?? 0) -
          (slotOf(format, result, b)?.order ?? 0),
      );

  it("lists the named categories first, then the rest in canonical order", () => {
    const result = solve(
      ruleSet(rules.group("r1", 0, ["knit", "top"])),
      format,
      catalog,
    );
    expect(rowOrder(result)).toEqual([
      "knit",
      "shirt",
      "coat",
      "trou",
      "dress",
    ]);
    expect(placementOf(result, "knit")?.reasons.at(-1)).toEqual({
      ruleId: "r1",
      text: 'Grouped by category: knit, top ("Sentence r1").',
    });
  });

  it("sorts by lightness within each group when a gradient applies too", () => {
    const cat = makeCatalog([
      product("k1", { category: "knit", lightness: 20 }),
      product("k2", { category: "knit", lightness: 80 }),
      product("c1", { category: "outerwear", lightness: 10 }),
      product("c2", { category: "outerwear", lightness: 70 }),
    ]);
    const result = solve(
      ruleSet(
        rules.group("r1", 0, ["outerwear", "knit"]),
        rules.gradient("r2", 10, "lightToDark"),
      ),
      format,
      cat,
    );
    expect(rowOrder(result)).toEqual(["c2", "c1", "k2", "k1"]);
    expect(reasonIds(result, "c1")).toEqual(["default-fill", "r1", "r2"]);
  });

  it("falls back to id order without any ordering rule", () => {
    expect(rowOrder(solve(ruleSet(), format, catalog))).toEqual([
      "coat",
      "dress",
      "knit",
      "shirt",
      "trou",
    ]);
  });

  it("lets the earlier grouping win on a conflict", () => {
    const result = solve(
      ruleSet(
        rules.group("r1", 0, ["knit"]),
        rules.group("r2", 10, ["top"]),
        rules.group("r3", 20, ["knit"]),
      ),
      format,
      catalog,
    );
    expect(rowOrder(result)[0]).toBe("knit");
    expect(result.warnings.map((w) => w.ruleId)).toEqual(["r2"]);
  });
});

describe("maxPerFixture", () => {
  it("caps every fixture and reports what no longer fits", () => {
    const format = makeFormat([railIn("a", "center"), railIn("b", "center")]);
    const catalog = makeCatalog(
      ["1", "2", "3", "4", "5", "6"].map((id) => product(id)),
    );
    const result = solve(ruleSet(rules.max("r1", 0, 2)), format, catalog);
    expect(result.placements).toHaveLength(4);
    for (const fixture of ["a", "b"]) {
      expect(
        result.placements.filter((p) => p.slotId.startsWith(`${fixture}:`)),
      ).toHaveLength(2);
    }
    expect(result.warnings.map((w) => w.kind)).toEqual([
      "capacity",
      "capacity",
    ]);
  });

  it("only caps the fixtures of its scope", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      railIn("back", "wall-back"),
    ]);
    const catalog = makeCatalog(
      ["1", "2", "3", "4", "5", "6"].map((id) => product(id)),
    );
    const result = solve(
      ruleSet(rules.max("r1", 0, 1, ["entrance"])),
      format,
      catalog,
    );
    const on = (fixture: string) =>
      result.placements.filter((p) => p.slotId.startsWith(`${fixture}:`))
        .length;
    expect(on("ent")).toBe(1);
    expect(on("back")).toBe(5);
  });

  it("keeps the earlier cap on a conflict and ignores an identical repeat", () => {
    const format = makeFormat([railIn("a", "center")]);
    const catalog = makeCatalog(["1", "2", "3"].map((id) => product(id)));
    const result = solve(
      ruleSet(
        rules.max("r1", 0, 2),
        rules.max("r2", 10, 3),
        rules.max("r3", 20, 2),
      ),
      format,
      catalog,
    );
    expect(result.placements).toHaveLength(2);
    expect(result.warnings.map((w) => [w.ruleId, w.kind])).toEqual([
      ["r2", "unsatisfiable"],
      [undefined, "capacity"],
    ]);
  });

  it("does not conflict across disjoint zones", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      railIn("back", "wall-back"),
    ]);
    const result = solve(
      ruleSet(
        rules.max("r1", 0, 1, ["entrance"]),
        rules.max("r2", 10, 3, ["wall-back"]),
      ),
      format,
      makeCatalog([product("a")]),
    );
    expect(result.warnings).toEqual([]);
  });
});
