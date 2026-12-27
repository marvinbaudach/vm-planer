import { catalog, EXAMPLES, FORMATS } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  appReducer,
  createInitialState,
  type AppAction,
  type AppState,
} from "../../src/state/app-state.ts";
import { derive } from "../../src/state/derive.ts";

function run(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function stateFor(formatId: AppState["formatId"], exampleId: string): AppState {
  return run(
    createInitialState(),
    { type: "setFormat", formatId },
    { type: "loadExample", exampleId },
  );
}

describe("derive", () => {
  it("solves the initial state and indexes placements by product and look", () => {
    const view = derive(createInitialState());
    expect(view.format).toBe(FORMATS.flagship);
    expect(view.guideline).toBe(EXAMPLES[0]?.guideline);
    expect(view.result.placements.length).toBeGreaterThan(0);
    for (const item of view.result.placements) {
      const found =
        item.kind === "product"
          ? view.byProduct.get(item.productId)
          : view.byLook.get(item.lookId);
      expect(found?.placement).toBe(item);
      expect(found?.slot.id).toBe(item.slotId);
    }
    expect(view.byLook.get("look-city")?.slot.zone).toBe("window");
  });

  it("lists exactly the catalog items that have no placement", () => {
    for (const formatId of ["flagship", "store", "shop-in-shop"] as const) {
      const view = derive(stateFor(formatId, "colour-story"));
      const placedProducts = new Set(view.byProduct.keys());
      expect(view.unplacedProducts.map((p) => p.id).sort()).toEqual(
        catalog.products
          .map((p) => p.id)
          .filter((id) => !placedProducts.has(id))
          .sort(),
      );
      expect(view.unplacedLooks.length + view.byLook.size).toBe(
        catalog.looks.length,
      );
    }
  });

  it("finds a capacity gap in the smallest format", () => {
    const view = derive(stateFor("shop-in-shop", "colour-story"));
    expect(view.unplacedLooks.length).toBeGreaterThan(0);
    expect(view.result.warnings.some((w) => w.kind === "capacity")).toBe(true);
  });

  it("targets the placements that cite a heroAtEyeLevel rule, at eye level", () => {
    const view = derive(createInitialState());
    const heroIds = catalog.products
      .filter((p) => p.tags.includes("hero"))
      .map((p) => p.id);
    expect(view.heroTargets.length).toBeGreaterThan(0);
    for (const target of view.heroTargets) {
      expect(target.slot.band).toBe("eye");
      expect(target.placement.kind).toBe("product");
      if (target.placement.kind === "product") {
        expect(heroIds).toContain(target.placement.productId);
      }
    }
  });

  it("has no hero targets when the rules cite no hero rule", () => {
    const view = derive(stateFor("flagship", "quiet-luxury"));
    expect(view.heroTargets).toEqual([]);
  });

  it("uses the stored guideline of an API result", () => {
    const state = run(
      createInitialState(),
      { type: "requestStarted", requestId: 1, guideline: "Custom." },
      {
        type: "requestSucceeded",
        requestId: 1,
        ruleSet: { rules: [], unsupported: [] },
      },
    );
    const view = derive(state);
    expect(view.guideline).toBe("Custom.");
    expect(view.heroTargets).toEqual([]);
  });

  it("re-solves instantly for another format without touching the rules", () => {
    const flagship = derive(createInitialState());
    const store = derive(
      appReducer(createInitialState(), {
        type: "setFormat",
        formatId: "store",
      }),
    );
    expect(store.ruleSet).toBe(flagship.ruleSet);
    expect(store.format.id).toBe("store");
  });
});
