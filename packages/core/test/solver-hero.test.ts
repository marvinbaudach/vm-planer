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
  slotOf,
  tableIn,
} from "./helpers/builders.ts";

describe("heroAtEyeLevel", () => {
  it("places an unplaced hero piece in the best eye slot store-wide", () => {
    const format = makeFormat([
      railIn("low", "wall-back", { bar: 120 }),
      railIn("eye", "center", { bar: 180 }),
    ]);
    const result = solve(
      ruleSet(rules.hero("r1", 0)),
      format,
      makeCatalog([product("h", { tags: ["hero"] }), product("x")]),
    );
    expect(slotOf(format, result, "h")?.fixtureId).toBe("eye");
    expect(placementOf(result, "h")?.reasons).toEqual([
      { ruleId: "r1", text: 'At eye level as a hero piece ("Sentence r1").' },
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("selects the hero tag when the selector is omitted or empty", () => {
    const format = makeFormat([railIn("eye", "center")]);
    const catalog = makeCatalog([
      product("h", { tags: ["hero"] }),
      product("x"),
    ]);
    const result = solve(ruleSet(rules.hero("r1", 0, {})), format, catalog);
    expect(reasonIds(result, "h")).toContain("r1");
    expect(reasonIds(result, "x")).not.toContain("r1");
  });

  it("honours an explicit selector", () => {
    const format = makeFormat([railIn("eye", "center")]);
    const catalog = makeCatalog([
      product("h", { tags: ["hero"] }),
      product("x"),
    ]);
    const result = solve(
      ruleSet(rules.hero("r1", 0, { productIds: ["x"] })),
      format,
      catalog,
    );
    expect(reasonIds(result, "x")).toContain("r1");
    expect(reasonIds(result, "h")).not.toContain("r1");
  });

  it("only adds a reason when the piece is already at eye level", () => {
    const format = makeFormat([railIn("ent", "entrance")]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["h"] }, "entrance"),
        rules.hero("r2", 10, { productIds: ["h"] }),
        rules.hero("r3", 20, { productIds: ["h"] }),
      ),
      format,
      makeCatalog([product("h", { tags: ["hero"] })]),
    );
    expect(reasonIds(result, "h")).toEqual(["r1", "r2", "r3"]);
    expect(result.warnings).toEqual([]);
  });

  it("moves a zone-assigned piece to an eye slot in the same zone", () => {
    // Presentation preference puts the knit on the (reach) table first.
    const format = makeFormat([
      tableIn("tbl", "entrance"),
      railIn("rail", "entrance"),
    ]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["knit"] }, "entrance"),
        rules.hero("r2", 10, { productIds: ["knit"] }),
      ),
      format,
      makeCatalog([product("knit", { presentations: ["folded", "hanging"] })]),
    );
    const slot = slotOf(format, result, "knit");
    expect(slot?.fixtureId).toBe("rail");
    expect(slot?.band).toBe("eye");
    expect(reasonIds(result, "knit")).toEqual(["r1", "r2"]);
    expect(result.warnings).toEqual([]);
  });

  it("keeps a zone-assigned piece in its zone when no eye slot is free there", () => {
    const format = makeFormat([
      tableIn("tbl", "center"),
      railIn("eye", "wall-back", { bar: 180 }),
    ]);
    const result = solve(
      ruleSet(
        rules.zone("r1", 0, { productIds: ["knit"] }, "center"),
        rules.hero("r2", 10, { productIds: ["knit"] }),
      ),
      format,
      makeCatalog([product("knit", { presentations: ["folded", "hanging"] })]),
    );
    expect(slotOf(format, result, "knit")?.zone).toBe("center");
    expect(reasonIds(result, "knit")).toEqual(["r1"]);
    expect(result.warnings).toEqual([
      {
        ruleId: "r2",
        kind: "unsatisfiable",
        message:
          "knit stays in the centre, kept there by ‘Sentence r1’; no free eye-level slot there for ‘Sentence r2’.",
      },
    ]);
  });

  it("warns once about a shortfall of eye slots", () => {
    const format = makeFormat([
      railIn("eye", "center", { slots: 2, bar: 180 }),
      railIn("reach", "wall-back", { bar: 120 }),
    ]);
    const catalog = makeCatalog(
      ["h1", "h2", "h3"].map((id) => product(id, { tags: ["hero"] })),
    );
    const result = solve(ruleSet(rules.hero("r1", 0)), format, catalog);
    expect(
      ["h1", "h2", "h3"].map((id) => slotOf(format, result, id)?.band),
    ).toEqual(["eye", "eye", "reach"]);
    expect(result.warnings).toEqual([
      {
        ruleId: "r1",
        kind: "unsatisfiable",
        message: "3 hero pieces but only 2 eye-level slots for ‘Sentence r1’.",
      },
    ]);
    expect(reasonIds(result, "h3")).toEqual(["default-fill"]);
  });

  it("respects caps when looking for eye slots", () => {
    const format = makeFormat([
      railIn("eye", "center", { bar: 180 }),
      railIn("reach", "wall-back", { bar: 120 }),
    ]);
    const catalog = makeCatalog(
      ["h1", "h2"].map((id) => product(id, { tags: ["hero"] })),
    );
    const result = solve(
      ruleSet(rules.hero("r1", 0), rules.max("r2", 10, 1, ["center"])),
      format,
      catalog,
    );
    expect(slotOf(format, result, "h1")?.band).toBe("eye");
    expect(slotOf(format, result, "h2")?.band).toBe("reach");
    expect(messages(result)).toEqual([
      "2 hero pieces but only 1 eye-level slots for ‘Sentence r1’.",
    ]);
  });

  it("reports a selector that matches nothing", () => {
    const format = makeFormat([railIn("eye", "center")]);
    const result = solve(
      ruleSet(rules.hero("r1", 0)),
      format,
      makeCatalog([product("x")]),
    );
    expect(messages(result)).toEqual([
      "‘Sentence r1’ matches no product in the catalog.",
    ]);
  });

  it("warns once in total about a shortfall, counting each piece once", () => {
    const format = makeFormat([
      railIn("eye", "center", { slots: 2, bar: 180 }),
      railIn("reach", "wall-back", { bar: 120 }),
    ]);
    const catalog = makeCatalog(
      ["h1", "h2", "h3"].map((id) => product(id, { tags: ["hero"] })),
    );
    const result = solve(
      ruleSet(
        rules.hero("r1", 0),
        rules.hero("r2", 20, { productIds: ["h3", "h1"] }),
      ),
      format,
      catalog,
    );
    expect(result.warnings).toEqual([
      {
        ruleId: "r1",
        kind: "unsatisfiable",
        message: "3 hero pieces but only 2 eye-level slots for ‘Sentence r1’.",
      },
    ]);
  });
});
