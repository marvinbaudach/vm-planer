import { catalog, EXAMPLES, type Rule } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { ruleLabel } from "../../src/domain/rule-label.ts";
import {
  joinList,
  scopeLabel,
  selectorLabel,
} from "../../src/domain/selector-label.ts";

const source = { text: "x", start: 0, end: 1 };

describe("ruleLabel", () => {
  const cases: [Rule, string][] = [
    [
      {
        id: "r",
        source,
        type: "colorGradient",
        scope: {},
        direction: "lightToDark",
      },
      "Colour gradient from light to dark across the whole store",
    ],
    [
      {
        id: "r",
        source,
        type: "colorGradient",
        scope: { zones: ["window", "wall-left"] },
        direction: "darkToLight",
      },
      "Colour gradient from dark to light in the window and left wall",
    ],
    [
      {
        id: "r",
        source,
        type: "groupByCategory",
        scope: {},
        order: ["outerwear", "knit", "top", "dress"],
      },
      "Group by category (outerwear, knitwear, tops, dresses) across the whole store",
    ],
    [
      { id: "r", source, type: "heroAtEyeLevel", selector: { tags: ["hero"] } },
      "Eye level for pieces tagged hero",
    ],
    [
      {
        id: "r",
        source,
        type: "zonePlacement",
        selector: { categories: ["knit"] },
        zone: "center",
      },
      "Place knitwear in the centre",
    ],
    [
      {
        id: "r",
        source,
        type: "lookOnMannequin",
        lookId: "look-city",
        zone: "window",
      },
      "Dress the window mannequin in the look ‘City’",
    ],
    [
      { id: "r", source, type: "maxPerFixture", scope: {}, max: 6 },
      "At most 6 pieces per fixture across the whole store",
    ],
  ];

  it.each(cases)("labels %j", (rule, expected) => {
    expect(ruleLabel(rule, catalog)).toBe(expected);
  });

  it("covers all six rule types and the singular", () => {
    expect(new Set(cases.map(([rule]) => rule.type)).size).toBe(6);
    expect(
      ruleLabel(
        {
          id: "r",
          source,
          type: "maxPerFixture",
          scope: { zones: ["center"] },
          max: 1,
        },
        catalog,
      ),
    ).toBe("At most 1 piece per fixture in the centre");
  });

  it("falls back to the id of an unknown look", () => {
    const label = ruleLabel(
      {
        id: "r",
        source,
        type: "lookOnMannequin",
        lookId: "look-x",
        zone: "entrance",
      },
      catalog,
    );
    expect(label).toBe("Dress the entrance mannequin in the look ‘look-x’");
  });

  it("labels every bundled example rule without leaking ids or empty text", () => {
    for (const example of EXAMPLES) {
      for (const rule of example.ruleSet.rules) {
        const label = ruleLabel(rule, catalog);
        expect(label.length).toBeGreaterThan(10);
        expect(label).not.toContain("undefined");
        expect(label).not.toContain("look-");
      }
    }
  });
});

describe("selectorLabel", () => {
  it("describes every field combination", () => {
    expect(selectorLabel({}, catalog)).toBe("all pieces");
    expect(selectorLabel({ categories: [], tags: [] }, catalog)).toBe(
      "all pieces",
    );
    expect(selectorLabel({ tags: ["hero", "new"] }, catalog)).toBe(
      "pieces tagged hero or new",
    );
    expect(selectorLabel({ categories: ["knit", "top"] }, catalog)).toBe(
      "knitwear or tops",
    );
    expect(
      selectorLabel({ categories: ["dress"], tags: ["core"] }, catalog),
    ).toBe("dresses tagged core");
    expect(
      selectorLabel({ productIds: ["coat-camel", "unknown-id"] }, catalog),
    ).toBe("Camel Wool Coat or unknown-id");
    expect(
      selectorLabel(
        { productIds: ["coat-camel"], categories: ["outerwear"] },
        catalog,
      ),
    ).toBe("Camel Wool Coat in outerwear");
  });
});

describe("scopeLabel and joinList", () => {
  it("treats an omitted or empty zone list as the whole store", () => {
    expect(scopeLabel({})).toBe("across the whole store");
    expect(scopeLabel({ zones: [] })).toBe("across the whole store");
    expect(scopeLabel({ zones: ["wall-back", "center", "window"] })).toBe(
      "in the back wall, centre and window",
    );
  });

  it("joins lists", () => {
    expect(joinList([])).toBe("");
    expect(joinList(["a"])).toBe("a");
    expect(joinList(["a", "b"])).toBe("a and b");
    expect(joinList(["a", "b", "c"], "or")).toBe("a, b or c");
  });
});
