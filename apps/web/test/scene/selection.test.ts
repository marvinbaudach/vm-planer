import type { Placement } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { ruleEffects } from "../../src/domain/rule-effects.ts";
import {
  CLICK_MAX_DELTA_PX,
  emphasisOf,
  isClick,
  isLookSelected,
  isPlacementSelected,
  isProductOutlined,
  isProductSelected,
  lookSelectionFor,
  selectionFor,
} from "../../src/scene/selection.ts";
import {
  appReducer,
  createInitialState,
  type Selection,
} from "../../src/state/app-state.ts";
import { derive } from "../../src/state/derive.ts";

const product: Placement = {
  kind: "product",
  productId: "coat-camel",
  slotId: "back-rail-1:0:0",
  reasons: [],
};
const look: Placement = {
  kind: "look",
  lookId: "look-city",
  slotId: "window-mq-1:0:0",
  reasons: [],
};

describe("selection mapping", () => {
  it("selects the product for a garment and the look for a mannequin", () => {
    expect(selectionFor(product)).toEqual({
      kind: "product",
      productId: "coat-camel",
    });
    expect(selectionFor(look)).toEqual({ kind: "look", lookId: "look-city" });
  });

  it("marks only the matching placement as selected", () => {
    const picked = selectionFor(product);
    expect(isPlacementSelected(picked, product)).toBe(true);
    expect(isPlacementSelected(picked, look)).toBe(false);
    expect(isPlacementSelected(null, product)).toBe(false);
    expect(isPlacementSelected(selectionFor(look), look)).toBe(true);
  });

  it("tells products from looks even when ids collide", () => {
    const selection = { kind: "look", lookId: "x" } as const;
    expect(isProductSelected(selection, "x")).toBe(false);
    expect(isLookSelected(selection, "x")).toBe(true);
    expect(isLookSelected(null, "x")).toBe(false);
  });

  it("treats a press that moved further than the threshold as a drag", () => {
    expect(isClick(0)).toBe(true);
    expect(isClick(CLICK_MAX_DELTA_PX)).toBe(true);
    expect(isClick(CLICK_MAX_DELTA_PX + 1)).toBe(false);
  });
});

describe("emphasis", () => {
  const effects = ruleEffects(derive(createInitialState()));
  const withProducts = effects.find((effect) => effect.productIds.length > 0);

  it("collects the pieces of the emphasised rule", () => {
    if (!withProducts) throw new Error("the start example places products");
    const emphasis = emphasisOf(effects, withProducts.rule.id);
    expect([...emphasis.productIds]).toEqual([...withProducts.productIds]);
    expect([...emphasis.lookIds]).toEqual([...withProducts.lookIds]);
  });

  it("emphasises nothing for no rule or an unknown one", () => {
    for (const ruleId of [null, "no-such-rule"]) {
      const emphasis = emphasisOf(effects, ruleId);
      expect(emphasis.productIds.size).toBe(0);
      expect(emphasis.lookIds.size).toBe(0);
    }
  });

  it("outlines the selected product and the products of the emphasised rule", () => {
    const emphasis = {
      productIds: new Set(["coat-camel"]),
      lookIds: new Set<string>(),
    };
    const selected: Selection = { kind: "product", productId: "knit-navy" };
    expect(isProductOutlined(selected, emphasis, "knit-navy")).toBe(true);
    expect(isProductOutlined(selected, emphasis, "coat-camel")).toBe(true);
    expect(isProductOutlined(selected, emphasis, "other")).toBe(false);
    expect(isProductOutlined(null, emphasis, "other")).toBe(false);
  });

  it("gives an emphasised look a selection that picks it, and passes the rest through", () => {
    const emphasis = {
      productIds: new Set<string>(),
      lookIds: new Set(["look-city"]),
    };
    const other: Selection = { kind: "product", productId: "coat-camel" };
    expect(lookSelectionFor(other, emphasis, "look-city")).toEqual({
      kind: "look",
      lookId: "look-city",
    });
    expect(lookSelectionFor(other, emphasis, "look-other")).toBe(other);
    expect(lookSelectionFor(null, emphasis, "look-other")).toBeNull();
  });
});

describe("double-click on a piece", () => {
  it("keeps the selection: its two clicks select, they never toggle", () => {
    const picked = selectionFor(product);
    const once = appReducer(createInitialState(), {
      type: "select",
      selection: picked,
    });
    const twice = appReducer(once, { type: "select", selection: picked });
    expect(twice.selection).toEqual(picked);
  });
});
