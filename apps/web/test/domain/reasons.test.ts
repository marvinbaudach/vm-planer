import { catalog, EXAMPLES, FORMATS } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { citedRuleIds, whyView, WHY_HINT } from "../../src/domain/reasons.ts";
import { appReducer, createInitialState } from "../../src/state/app-state.ts";
import { derive, deriveFrom } from "../../src/state/derive.ts";

const colourStory = EXAMPLES.find((e) => e.id === "colour-story");
if (!colourStory) throw new Error("example missing");

describe("whyView", () => {
  it("shows a hint when nothing is selected or the selection is unknown", () => {
    const view = derive(createInitialState());
    expect(whyView(null, view)).toEqual({ kind: "empty", hint: WHY_HINT });
    expect(whyView({ kind: "product", productId: "nope" }, view).kind).toBe(
      "empty",
    );
    expect(whyView({ kind: "look", lookId: "nope" }, view).kind).toBe("empty");
  });

  it("lists slot, fixture type, band and reasons for a product in a slot and in a look", () => {
    const view = derive(createInitialState());
    const why = whyView({ kind: "product", productId: "coat-camel" }, view);
    if (why.kind !== "placed") throw new Error("expected placed");
    expect(why.title).toBe("Camel Wool Coat");
    expect(why.entries).toHaveLength(2);

    const own = why.entries[0];
    const placement = view.byProduct.get("coat-camel");
    expect(own?.key).toBe(placement?.slot.id);
    expect(own?.fixtureType).toBe("rail");
    expect(own?.band).toBe("eye level");
    expect(own?.lookNote).toBeUndefined();
    expect(own?.reasons).toEqual(placement?.placement.reasons);
    expect(own?.reasons.some((r) => r.ruleId === "r2")).toBe(true);

    const viaLook = why.entries[1];
    expect(viaLook?.lookNote).toBe(
      "part of the look ‘City’ on the window mannequin",
    );
    expect(viaLook?.zone).toBe("window");
    expect(viaLook?.fixtureType).toBe("mannequin");
    expect(viaLook?.reasons.map((r) => r.ruleId)).toContain("r3");
  });

  it("explains a look through its own placement", () => {
    const view = derive(createInitialState());
    const why = whyView({ kind: "look", lookId: "look-city" }, view);
    if (why.kind !== "placed") throw new Error("expected placed");
    expect(why.title).toBe("City");
    expect(why.entries).toHaveLength(1);
    expect(why.entries[0]?.zone).toBe("window");
    expect(why.entries[0]?.lookNote).toBeUndefined();
  });

  it("shows the capacity message of a product that has no slot (real solver output)", () => {
    const flagship = FORMATS.flagship;
    const trimmed = {
      ...flagship,
      fixtures: flagship.fixtures.filter((f) => f.type === "mannequin"),
    };
    const view = deriveFrom(
      trimmed,
      colourStory.guideline,
      colourStory.ruleSet,
      catalog,
    );
    const lookless = catalog.products.find(
      (p) => !catalog.looks.some((l) => l.productIds.includes(p.id)),
    );
    if (!lookless) throw new Error("no product outside the looks");
    const why = whyView({ kind: "product", productId: lookless.id }, view);
    expect(why).toEqual({
      kind: "unplaced",
      title: lookless.name,
      message: `No free slot left for ${lookless.name}; it is not shown.`,
    });
  });

  it("still shows a product through its look when the product has no slot of its own", () => {
    const flagship = FORMATS.flagship;
    const trimmed = {
      ...flagship,
      fixtures: flagship.fixtures.filter((f) => f.type === "mannequin"),
    };
    const view = deriveFrom(
      trimmed,
      colourStory.guideline,
      colourStory.ruleSet,
      catalog,
    );
    const why = whyView({ kind: "product", productId: "coat-camel" }, view);
    if (why.kind !== "placed") throw new Error("expected placed");
    expect(why.entries).toHaveLength(1);
    expect(why.entries[0]?.lookNote).toContain("‘City’");
  });

  it("shows the capacity message of a look without a free mannequin (real solver output)", () => {
    const state = appReducer(createInitialState(), {
      type: "setFormat",
      formatId: "shop-in-shop",
    });
    const view = derive(state);
    const unplaced = view.unplacedLooks[0];
    if (!unplaced) throw new Error("expected an unplaced look");
    const why = whyView({ kind: "look", lookId: unplaced.id }, view);
    expect(why).toEqual({
      kind: "unplaced",
      title: unplaced.name,
      message: `No free mannequin left for ${unplaced.name}; it is not shown.`,
    });
  });
});

describe("citedRuleIds and fixture ids", () => {
  it("names the fixture of every entry", () => {
    const view = derive(createInitialState());
    const why = whyView({ kind: "product", productId: "coat-camel" }, view);
    if (why.kind !== "placed") throw new Error("expected placed");
    expect(why.entries[0]?.fixtureId).toBe(
      view.byProduct.get("coat-camel")?.slot.fixtureId,
    );
    expect(why.entries[1]?.fixtureId).toBe(
      view.byLook.get("look-city")?.slot.fixtureId,
    );
  });

  it("collects the rules cited by the placement, including the look's", () => {
    const view = derive(createInitialState());
    const why = whyView({ kind: "product", productId: "coat-camel" }, view);
    expect([...citedRuleIds(why)].sort()).toEqual(["r1", "r2", "r3"]);
  });

  it("is empty for a hint or an unplaced piece", () => {
    const view = derive(createInitialState());
    expect(citedRuleIds(whyView(null, view)).size).toBe(0);
    expect(
      citedRuleIds({ kind: "unplaced", title: "x", message: "y" }).size,
    ).toBe(0);
  });
});
