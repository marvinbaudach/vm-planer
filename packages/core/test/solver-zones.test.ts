import { describe, expect, it } from "vitest";
import { solve } from "../src/solver/solve.ts";
import {
  makeCatalog,
  makeFormat,
  mannequinIn,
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

describe("zonePlacement", () => {
  it("places the selection in the target zone and explains it", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      railIn("wall", "wall-back"),
    ]);
    const catalog = makeCatalog([
      product("coat1", { category: "outerwear" }),
      product("coat2", { category: "outerwear" }),
      product("top1"),
    ]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, { categories: ["outerwear"] }, "entrance")),
      format,
      catalog,
    );
    expect(slotOf(format, result, "coat1")?.zone).toBe("entrance");
    expect(slotOf(format, result, "coat2")?.zone).toBe("entrance");
    expect(slotOf(format, result, "top1")?.zone).toBe("wall-back");
    expect(placementOf(result, "coat1")?.reasons).toEqual([
      { ruleId: "r1", text: 'In the entrance because of "Sentence r1".' },
    ]);
    expect(reasonIds(result, "top1")).toEqual(["default-fill"]);
    expect(result.warnings).toEqual([]);
  });

  it("places hero pieces first when the zone cannot take everything", () => {
    const format = makeFormat([
      railIn("ent", "entrance", { slots: 2 }),
      railIn("wall", "wall-back"),
    ]);
    const catalog = makeCatalog([
      product("a"),
      product("b"),
      product("z", { tags: ["hero"] }),
    ]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, {}, "entrance"),
        rules.hero("r2", 20, { tags: ["hero"] }),
      ),
      format,
      catalog,
    );
    expect(slotOf(format, result, "z")?.zone).toBe("entrance");
    expect(slotOf(format, result, "a")?.zone).toBe("entrance");
    expect(slotOf(format, result, "b")?.zone).toBe("wall-back");
    expect(result.warnings).toEqual([
      {
        ruleId: "r1",
        kind: "unsatisfiable",
        message:
          "Only 2 of 3 pieces for ‘Sentence r1’ fit in the entrance; b left for default fill.",
      },
    ]);
  });

  it("falls back when the zone has no slot of a usable kind", () => {
    const format = makeFormat([
      mannequinIn("mq", "window"),
      railIn("ent", "entrance"),
    ]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, { productIds: ["coat"] }, "window")),
      format,
      makeCatalog([product("coat")]),
    );
    expect(slotOf(format, result, "coat")?.zone).toBe("entrance");
    expect(placementOf(result, "coat")?.reasons).toEqual([
      {
        ruleId: "r1",
        text: 'No window in this format, so placed at the entrance ("Sentence r1").',
      },
    ]);
    expect(result.warnings).toEqual([
      {
        ruleId: "r1",
        kind: "zoneFallback",
        message:
          "No window in this format; ‘Sentence r1’ was applied to the entrance instead.",
      },
    ]);
  });

  it("follows the whole chain to the centre", () => {
    const format = makeFormat([
      railIn("back", "wall-back"),
      tableIn("tbl", "center"),
    ]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, { productIds: ["knit"] }, "window")),
      format,
      makeCatalog([product("knit", { presentations: ["folded"] })]),
    );
    expect(slotOf(format, result, "knit")?.zone).toBe("center");
    expect(placementOf(result, "knit")?.reasons[0]?.text).toBe(
      'No window in this format, so placed at the centre ("Sentence r1").',
    );
  });

  it("is unsatisfiable when the chain is exhausted; default fill still places", () => {
    const format = makeFormat([railIn("back", "wall-back")]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, { productIds: ["knit"] }, "center")),
      format,
      makeCatalog([product("knit", { presentations: ["hanging"] })]),
    );
    expect(result.warnings).toEqual([
      expect.objectContaining({ ruleId: "r1", kind: "unsatisfiable" }),
    ]);
    expect(reasonIds(result, "knit")).toEqual(["default-fill"]);
  });

  it("does not fall back when the zone exists but is full (a capacity problem)", () => {
    const format = makeFormat([
      railIn("ent", "entrance", { slots: 1 }),
      railIn("back", "wall-back"),
    ]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, {}, "entrance")),
      format,
      makeCatalog([product("a"), product("b")]),
    );
    expect(result.warnings.map((w) => w.kind)).toEqual(["unsatisfiable"]);
    expect(slotOf(format, result, "b")?.zone).toBe("wall-back");
  });

  it("spills into the next fixture of the zone when a cap is reached", () => {
    const format = makeFormat([
      railIn("ra", "entrance"),
      railIn("rb", "entrance"),
    ]);
    const products = ["a", "b", "c", "d", "e"].map((id) => product(id));
    const result = solve(
      ruleSet(rules.zone("r1", 0, {}, "entrance"), rules.max("r2", 20, 2)),
      format,
      makeCatalog(products),
    );
    const onFixture = (id: string) =>
      result.placements.filter((p) => p.slotId.startsWith(`${id}:`)).length;
    expect(onFixture("ra")).toBe(2);
    expect(onFixture("rb")).toBe(2);
    // The fifth piece fits nowhere: the zone rule and default fill both report it.
    expect(result.warnings.map((w) => w.kind)).toEqual([
      "unsatisfiable",
      "capacity",
    ]);
    expect(result.placements).toHaveLength(4);
  });

  it("lets the earlier rule keep a product that two rules send to different zones", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      railIn("back", "wall-back"),
    ]);
    const catalog = makeCatalog([product("coat"), product("top")]);
    const result = solve(
      ruleSet(
        rules.zone("r2", 10, { productIds: ["coat", "top"] }, "wall-back"),
        rules.zone("r1", 0, { productIds: ["coat"] }, "entrance"),
      ),
      format,
      catalog,
    );
    expect(slotOf(format, result, "coat")?.zone).toBe("entrance");
    expect(slotOf(format, result, "top")?.zone).toBe("wall-back");
    expect(reasonIds(result, "coat")).toEqual(["r1"]);
    expect(result.warnings).toEqual([
      {
        ruleId: "r2",
        kind: "unsatisfiable",
        message:
          "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins. coat stays in the entrance.",
      },
    ]);
  });

  it("groups conflict warnings per winning rule", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      railIn("back", "wall-back"),
      tableIn("tbl", "center"),
    ]);
    const catalog = makeCatalog([
      product("a", { presentations: ["hanging", "folded"] }),
      product("b", { presentations: ["hanging", "folded"] }),
    ]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["a"] }, "entrance"),
        rules.zone("r2", 10, { productIds: ["b"] }, "wall-back"),
        rules.zone("r3", 20, { productIds: ["a", "b"] }, "center"),
      ),
      format,
      catalog,
    );
    expect(result.warnings).toHaveLength(2);
    expect(messages(result)[0]).toContain("conflicts with ‘Sentence r1’");
    expect(messages(result)[1]).toContain("conflicts with ‘Sentence r2’");
  });

  it("treats a repeat in the same zone as no conflict and adds the second reason", () => {
    const format = makeFormat([railIn("ent", "entrance")]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["coat"] }, "entrance"),
        rules.zone("r2", 10, { productIds: ["coat"] }, "entrance"),
      ),
      format,
      makeCatalog([product("coat")]),
    );
    expect(result.warnings).toEqual([]);
    expect(reasonIds(result, "coat")).toEqual(["r1", "r2"]);
  });

  it("retries a product that an earlier rule could not place", () => {
    const format = makeFormat([railIn("ent", "entrance", { slots: 1 })]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, {}, "entrance"),
        rules.zone("r2", 10, { productIds: ["b"] }, "entrance"),
      ),
      format,
      makeCatalog([product("a"), product("b")]),
    );
    // Only one slot: b fails twice, once per rule, and ends up unshown.
    expect(result.warnings.map((w) => w.ruleId)).toEqual([
      "r1",
      "r2",
      undefined,
    ]);
    expect(result.warnings.at(-1)?.kind).toBe("capacity");
  });

  it("reports a selection that matches no product", () => {
    const format = makeFormat([railIn("ent", "entrance")]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, { productIds: ["ghost"] }, "entrance")),
      format,
      makeCatalog([product("a")]),
    );
    expect(messages(result)).toEqual([
      "‘Sentence r1’ matches no product in the catalog.",
    ]);
  });

  it("applies an empty selector to every product", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      railIn("back", "wall-back"),
    ]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, {}, "entrance")),
      format,
      makeCatalog([product("a"), product("b")]),
    );
    expect(reasonIds(result, "a")).toEqual(["r1"]);
    expect(reasonIds(result, "b")).toEqual(["r1"]);
  });
});

describe("slot ranking", () => {
  it("prefers the presentation that comes first in the product's list", () => {
    const format = makeFormat([
      tableIn("tbl", "center"),
      railIn("rail", "center"),
    ]);
    const folded = solve(
      ruleSet(rules.zone("r1", 0, {}, "center")),
      format,
      makeCatalog([product("p", { presentations: ["folded", "hanging"] })]),
    );
    const hanging = solve(
      ruleSet(rules.zone("r1", 0, {}, "center")),
      format,
      makeCatalog([product("p", { presentations: ["hanging", "folded"] })]),
    );
    expect(slotOf(format, folded, "p")?.fixtureId).toBe("tbl");
    expect(slotOf(format, hanging, "p")?.fixtureId).toBe("rail");
  });

  it("prefers the eye band, then reach, then high, then low", () => {
    const format = makeFormat([shelfIn("shelf", "center", [40, 80, 125, 165])]);
    const catalog = makeCatalog(
      ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) =>
        product(id, { presentations: ["folded"] }),
      ),
    );
    const result = solve(
      ruleSet(rules.zone("r1", 0, {}, "center")),
      format,
      catalog,
    );
    const bands = result.placements.map((p) => {
      const slot = slotOf(
        format,
        result,
        p.kind === "product" ? p.productId : p.lookId,
      );
      return slot?.band;
    });
    expect([...bands].sort()).toEqual([
      "eye",
      "eye",
      "high",
      "high",
      "low",
      "low",
      "reach",
      "reach",
    ]);
    // Two pieces per level; the first two fill the eye row.
    const eye = ["a", "b"].map((id) => slotOf(format, result, id)?.band);
    expect(eye).toEqual(["eye", "eye"]);
    const second = ["c", "d"].map((id) => slotOf(format, result, id)?.band);
    expect(second).toEqual(["reach", "reach"]);
    const third = ["e", "f"].map((id) => slotOf(format, result, id)?.band);
    expect(third).toEqual(["high", "high"]);
  });
});

describe("default fill", () => {
  it("balances products across zones in the fixed zone order", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      railIn("back", "wall-back"),
      railIn("mid", "center"),
    ]);
    const result = solve(
      ruleSet(),
      format,
      makeCatalog(["a", "b", "c", "d", "e", "f"].map((id) => product(id))),
    );
    const zoneOf = (id: string) => slotOf(format, result, id)?.zone;
    expect(["a", "b", "c"].map(zoneOf)).toEqual([
      "wall-back",
      "center",
      "entrance",
    ]);
    expect(["d", "e", "f"].map(zoneOf)).toEqual([
      "wall-back",
      "center",
      "entrance",
    ]);
    expect(placementOf(result, "a")?.reasons).toEqual([
      {
        ruleId: "default-fill",
        text: "No rule placed this piece; it fills a free slot on the back wall.",
      },
    ]);
  });

  it("alternates between the fixtures of a zone, fewest pieces first", () => {
    const format = makeFormat([railIn("rb", "center"), railIn("ra", "center")]);
    const result = solve(
      ruleSet(),
      format,
      makeCatalog(["a", "b", "c"].map((id) => product(id))),
    );
    expect(
      ["a", "b", "c"].map((id) => slotOf(format, result, id)?.fixtureId),
    ).toEqual(["ra", "rb", "ra"]);
  });

  it("raises a capacity warning for a product that fits nowhere", () => {
    const format = makeFormat([railIn("r", "center", { slots: 1 })]);
    const result = solve(
      ruleSet(),
      format,
      makeCatalog([product("a"), product("b")]),
    );
    expect(placementOf(result, "b")).toBeUndefined();
    expect(result.warnings).toEqual([
      {
        kind: "capacity",
        message: "No free slot left for b; it is not shown.",
      },
    ]);
  });

  it("never puts a hanging-only product on a folded slot", () => {
    const format = makeFormat([tableIn("tbl", "center")]);
    const result = solve(ruleSet(), format, makeCatalog([product("a")]));
    expect(result.placements).toEqual([]);
    expect(result.warnings.map((w) => w.kind)).toEqual(["capacity"]);
  });
});

describe("zonePlacement claims", () => {
  const full = () =>
    makeFormat([
      railIn("ctr", "center", { slots: 1 }),
      railIn("back", "wall-back"),
      railIn("ent", "entrance"),
    ]);
  const kinds = (result: ReturnType<typeof solve>) =>
    result.warnings.map((w) => w.kind);

  it("does not claim a product that did not fit, so a later rule is no conflict", () => {
    const format = full();
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, {}, "center"),
        rules.zone("r2", 10, { productIds: ["b"] }, "entrance"),
      ),
      format,
      makeCatalog([product("a"), product("b")]),
    );
    expect(slotOf(format, result, "a")?.zone).toBe("center");
    expect(slotOf(format, result, "b")?.zone).toBe("entrance");
    expect(reasonIds(result, "b")).toEqual(["r2"]);
    expect(messages(result)).toEqual([
      "Only 1 of 2 pieces for ‘Sentence r1’ fit in the centre; b left for default fill.",
    ]);
  });

  it("leaves an overflow piece to default fill, without a conflict", () => {
    const format = full();
    const result = solve(
      ruleSet(rules.zone("r1", 0, {}, "center")),
      format,
      makeCatalog([product("a"), product("b")]),
    );
    expect(slotOf(format, result, "b")?.zone).toBe("wall-back");
    expect(reasonIds(result, "b")).toEqual(["default-fill"]);
    expect(kinds(result)).toEqual(["unsatisfiable"]);
  });

  it("lets a hero rule place a piece the full zone could not take", () => {
    const format = makeFormat([
      railIn("ctr", "center", { slots: 1 }),
      railIn("eye", "wall-back", { bar: 180 }),
    ]);
    const result = solve(
      ruleSet(rules.zone("r1", 0, {}, "center"), rules.hero("r2", 10)),
      format,
      makeCatalog([
        product("a", { tags: ["hero"] }),
        product("b", { tags: ["hero"] }),
      ]),
    );
    expect(slotOf(format, result, "b")?.band).toBe("eye");
    expect(slotOf(format, result, "b")?.zone).toBe("wall-back");
    expect(reasonIds(result, "b")).toEqual(["r2"]);
    expect(kinds(result)).toEqual(["unsatisfiable"]);
  });

  it("reports a conflict without a fallback warning for the losing rule", () => {
    const format = full();
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["coat"] }, "wall-back"),
        rules.zone("r2", 10, { productIds: ["coat"] }, "window"),
      ),
      format,
      makeCatalog([product("coat")]),
    );
    expect(slotOf(format, result, "coat")?.zone).toBe("wall-back");
    expect(reasonIds(result, "coat")).toEqual(["r1"]);
    expect(messages(result)).toEqual([
      "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins. coat stays in the back wall.",
    ]);
  });

  it("treats different requested zones that fall back to the same zone as a conflict", () => {
    const format = full();
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["coat"] }, "entrance"),
        rules.zone("r2", 10, { productIds: ["coat"] }, "window"),
      ),
      format,
      makeCatalog([product("coat")]),
    );
    expect(reasonIds(result, "coat")).toEqual(["r1"]);
    expect(messages(result)).toEqual([
      "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins. coat stays in the entrance.",
    ]);
  });

  it("names the zone a fallback placed the product in", () => {
    const format = full();
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["coat"] }, "window"),
        rules.zone("r2", 10, { productIds: ["coat"] }, "wall-back"),
      ),
      format,
      makeCatalog([product("coat")]),
    );
    expect(slotOf(format, result, "coat")?.zone).toBe("entrance");
    expect(messages(result, "unsatisfiable")).toEqual([
      "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins. coat stays in the entrance.",
    ]);
  });

  it("explains a repeat by where the product sits, not by where the rule's other pieces went", () => {
    const format = makeFormat([
      railIn("ent", "entrance"),
      tableIn("ctr", "center"),
    ]);
    const catalog = makeCatalog([
      product("knit", { presentations: ["folded"] }),
      product("shirt"),
    ]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["knit"] }, "window"),
        rules.zone("r2", 10, { productIds: ["knit", "shirt"] }, "window"),
      ),
      format,
      catalog,
    );
    expect(slotOf(format, result, "knit")?.zone).toBe("center");
    expect(slotOf(format, result, "shirt")?.zone).toBe("entrance");
    const text = (id: string) =>
      placementOf(result, id)?.reasons.map((r) => r.text);
    expect(text("knit")).toEqual([
      'No window in this format, so placed at the centre ("Sentence r1").',
      'No window in this format, so placed at the centre ("Sentence r2").',
    ]);
    expect(text("shirt")).toEqual([
      'No window in this format, so placed at the entrance ("Sentence r2").',
    ]);
  });
});
