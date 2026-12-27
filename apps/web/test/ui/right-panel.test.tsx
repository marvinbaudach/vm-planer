import { EXAMPLES } from "@vm-planner/core";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  appReducer,
  createInitialState,
  emphasisedRuleId,
  type AppState,
} from "../../src/state/app-state.ts";
import { derive } from "../../src/state/derive.ts";
import { RightPanel } from "../../src/ui/RightPanel.tsx";
import { SceneKeys } from "../../src/ui/SceneKeys.tsx";
import { TopBar } from "../../src/ui/TopBar.tsx";
import { renderWithState } from "../helpers/render.tsx";

// Vitest runs with globals off, so Testing Library does not register its own cleanup.
afterEach(cleanup);

const withState = (
  state: AppState,
  ...actions: Parameters<typeof appReducer>[1][]
) => actions.reduce(appReducer, state);

describe("WhyPanel in the right panel", () => {
  it("shows a hint when nothing is selected", () => {
    renderWithState(<RightPanel />);
    expect(
      screen.getByText("Select a piece in the store to see why it is there."),
    ).toBeTruthy();
  });

  it("shows placement, reasons and the look note for a selected product", () => {
    const state = withState(createInitialState(), {
      type: "select",
      selection: { kind: "product", productId: "coat-camel" },
    });
    renderWithState(<RightPanel />, state);
    const panel = screen
      .getByRole("heading", { name: "Why is this here?" })
      .closest("section");
    if (!panel) throw new Error("panel missing");
    const scope = within(panel);

    expect(scope.getByText("Camel Wool Coat")).toBeTruthy();
    expect(scope.getByText(/rail · eye level/)).toBeTruthy();
    expect(
      scope.getByText("part of the look ‘City’ on the window mannequin"),
    ).toBeTruthy();
    const reasons =
      derive(state).byProduct.get("coat-camel")?.placement.reasons;
    if (!reasons?.[0]) throw new Error("expected reasons");
    for (const reason of reasons) {
      expect(scope.getAllByText(reason.text).length).toBeGreaterThan(0);
    }
  });

  it("shows the capacity message for an unplaced look", () => {
    const state = withState(
      createInitialState(),
      { type: "setFormat", formatId: "shop-in-shop" },
      { type: "loadExample", exampleId: "quiet-luxury" },
      { type: "select", selection: { kind: "look", lookId: "look-city" } },
    );
    renderWithState(<RightPanel />, state);
    const panel = screen
      .getByRole("heading", { name: "Why is this here?" })
      .closest("section");
    if (!panel) throw new Error("panel missing");
    expect(
      within(panel).getByText(
        "No free mannequin left for City; it is not shown.",
      ),
    ).toBeTruthy();
  });
});

const card = (ruleId: string): HTMLElement => {
  const example = EXAMPLES[0];
  const rule = example?.ruleSet.rules.find((r) => r.id === ruleId);
  if (!rule) throw new Error(`no rule ${ruleId}`);
  const button = screen.getByRole("button", {
    name: new RegExp(rule.source.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  });
  const item = button.closest("li");
  if (!item) throw new Error("card missing");
  return item;
};

const toggleOf = (item: HTMLElement): HTMLElement => {
  const button = within(item).getAllByRole("button")[0];
  if (!button) throw new Error("toggle missing");
  return button;
};

describe("What the agent understood", () => {
  it("shows one card per rule in guideline order with quote, label and status", () => {
    renderWithState(<RightPanel />);
    const region = screen.getByRole("region", {
      name: "What the agent understood",
    });
    const items = within(region).getAllByRole("listitem");
    const rules = EXAMPLES[0]?.ruleSet.rules ?? [];
    expect(items).toHaveLength(rules.length);
    rules.forEach((rule, index) => {
      expect(items[index]?.textContent).toContain(rule.source.text);
    });
    expect(items[0]?.textContent).toContain(
      "Colour gradient from light to dark",
    );
    expect(items[0]?.textContent).toContain("Applied · 10 pieces");
    expect(items[3]?.textContent).toContain("Applied");
    expect(items[3]?.textContent).not.toContain("Applied ·");
  });

  it("no longer shows the read-only guideline copy or the separate rules list", () => {
    renderWithState(<RightPanel />);
    expect(
      screen.queryByRole("heading", { name: "Applied guideline" }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: "Rules" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Warnings" })).toBeNull();
  });

  it("shows a rule's warnings under its card and its status", () => {
    const state = withState(
      createInitialState(),
      { type: "setFormat", formatId: "shop-in-shop" },
      { type: "loadExample", exampleId: "category-story" },
    );
    const view = renderWithState(<RightPanel />, state);
    const example = EXAMPLES.find((e) => e.id === "category-story");
    const failed = example?.ruleSet.rules.find((r) => r.id === "r3");
    if (!failed) throw new Error("no rule");
    const item = screen.getByText(failed.source.text).closest("li");
    if (!item) throw new Error("card missing");
    expect(item.textContent).toContain("Couldn't follow");
    const warning = derive(view.state()).result.warnings.find(
      (w) => w.ruleId === "r3",
    );
    expect(warning).toBeDefined();
    expect(within(item).getByText(warning?.message ?? "")).toBeTruthy();
  });

  it("hovering or focusing a card emphasises its rule, leaving clears it", () => {
    const view = renderWithState(<RightPanel />);
    const item = card("r2");
    fireEvent.mouseEnter(item);
    expect(view.state().hoveredRuleId).toBe("r2");
    fireEvent.mouseLeave(item);
    expect(view.state().hoveredRuleId).toBeNull();
    fireEvent.focus(toggleOf(item));
    expect(view.state().focusedRuleId).toBe("r2");
    expect(view.state().hoveredRuleId).toBeNull();
    fireEvent.blur(toggleOf(item));
    expect(view.state().focusedRuleId).toBeNull();
  });

  it("keeps a focused card emphasised when the pointer leaves another card", () => {
    const view = renderWithState(<RightPanel />);
    fireEvent.focus(toggleOf(card("r1")));
    fireEvent.mouseEnter(card("r2"));
    fireEvent.mouseLeave(card("r2"));
    expect(emphasisedRuleId(view.state())).toBe("r1");
  });

  it("drops the emphasis when a focused card is released with Esc", () => {
    const view = renderWithState(
      <>
        <RightPanel />
        <SceneKeys />
      </>,
    );
    const toggle = toggleOf(card("r2"));
    fireEvent.focus(toggle);
    fireEvent.click(toggle);
    expect(emphasisedRuleId(view.state())).toBe("r2");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(emphasisedRuleId(view.state())).toBeNull();
  });

  it("pins on click, releases on a second click and on Esc", () => {
    // Esc is the scene's one key listener's business, so it is mounted beside the panel.
    const view = renderWithState(
      <>
        <RightPanel />
        <SceneKeys />
      </>,
    );
    const toggle = toggleOf(card("r2"));
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(view.state().pinnedRuleId).toBe("r2");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(view.state().pinnedRuleId).toBeNull();
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggle);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(view.state().pinnedRuleId).toBeNull();
  });

  it("marks the cards of the rules that placed the selected piece", () => {
    const state = withState(createInitialState(), {
      type: "select",
      selection: { kind: "product", productId: "coat-camel" },
    });
    renderWithState(<RightPanel />, state);
    const marked = (id: string): string | null =>
      card(id).getAttribute("data-marked");
    // The gradient and the hero rule placed it; the look rule only via the look.
    expect(marked("r1")).toBe("true");
    expect(marked("r2")).toBe("true");
    expect(marked("r3")).toBe("true");
    expect(marked("r4")).toBe("false");
  });

  it("marks no card when nothing is selected", () => {
    renderWithState(<RightPanel />);
    for (const id of ["r1", "r2", "r3", "r4"]) {
      expect(card(id).getAttribute("data-marked")).toBe("false");
    }
  });
});

describe("reasons in the Why panel", () => {
  const selected = withState(createInitialState(), {
    type: "select",
    selection: { kind: "product", productId: "coat-camel" },
  });
  const why = (): HTMLElement => {
    const section = screen
      .getByRole("heading", { name: "Why is this here?" })
      .closest("section");
    if (!section) throw new Error("panel missing");
    return section;
  };

  it("names the rule card of a reason and links that card while it is hovered", () => {
    renderWithState(<RightPanel />, selected);
    const tag = within(why()).getAllByRole("button", { name: "Rule 2" })[0];
    const reasonItem = tag?.closest("li");
    if (!tag || !reasonItem) throw new Error("reason missing");
    // The piece is not placed by the cap, so no reason names it.
    expect(within(why()).queryByRole("button", { name: "Rule 4" })).toBeNull();
    expect(card("r2").getAttribute("data-linked")).toBe("false");
    fireEvent.mouseEnter(reasonItem);
    expect(card("r2").getAttribute("data-linked")).toBe("true");
    expect(card("r1").getAttribute("data-linked")).toBe("false");
    fireEvent.mouseLeave(reasonItem);
    expect(card("r2").getAttribute("data-linked")).toBe("false");
  });

  it("links the card on keyboard focus of the tag too", () => {
    renderWithState(<RightPanel />, selected);
    const tag = within(why()).getAllByRole("button", { name: "Rule 1" })[0];
    if (!tag) throw new Error("rule tag missing");
    fireEvent.focus(tag);
    expect(card("r1").getAttribute("data-linked")).toBe("true");
    fireEvent.blur(tag);
    expect(card("r1").getAttribute("data-linked")).toBe("false");
  });

  it("pins the card of a reason when its tag is clicked", () => {
    const view = renderWithState(<RightPanel />, selected);
    const tag = within(why()).getAllByRole("button", { name: "Rule 2" })[0];
    if (!tag) throw new Error("rule tag missing");
    fireEvent.click(tag);
    expect(view.state().pinnedRuleId).toBe("r2");
  });

  it("offers Look closer, which requests the fixture view of the placement", () => {
    const view = renderWithState(<RightPanel />, selected);
    const fixtureId =
      derive(selected).byProduct.get("coat-camel")?.slot.fixtureId;
    fireEvent.click(within(why()).getByRole("button", { name: "Look closer" }));
    expect(view.state().cameraPreset).toEqual({ kind: "fixture", fixtureId });
    expect(view.state().cameraRequest).toBe(1);
  });

  it("offers no Look closer without a selection or for an unplaced piece", () => {
    renderWithState(<RightPanel />);
    expect(screen.queryByRole("button", { name: "Look closer" })).toBeNull();
    cleanup();
    const unplaced = withState(
      createInitialState(),
      { type: "setFormat", formatId: "shop-in-shop" },
      { type: "loadExample", exampleId: "quiet-luxury" },
      { type: "select", selection: { kind: "look", lookId: "look-city" } },
    );
    renderWithState(<RightPanel />, unplaced);
    expect(screen.queryByRole("button", { name: "Look closer" })).toBeNull();
  });
});

describe("Not shown", () => {
  it("lists capacity warnings that belong to no rule", () => {
    const state = withState(
      createInitialState(),
      { type: "setFormat", formatId: "shop-in-shop" },
      { type: "loadExample", exampleId: "quiet-luxury" },
    );
    renderWithState(<RightPanel />, state);
    const section = screen
      .getByRole("heading", { name: "Not shown" })
      .closest("section");
    if (!section) throw new Error("section missing");
    const capacity = derive(state).result.warnings.filter(
      (w) => w.kind === "capacity",
    );
    expect(capacity.length).toBeGreaterThan(0);
    for (const warning of capacity) {
      expect(within(section).getByText(warning.message)).toBeTruthy();
    }
  });

  it("says so when everything is on display", () => {
    renderWithState(<RightPanel />);
    expect(screen.getByText("Everything is on display.")).toBeTruthy();
  });
});

describe("Why panel scrolling", () => {
  // jsdom does not implement scrollIntoView; the panel tolerates its absence and uses it when present.
  const stubScrollIntoView = () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    return scrollIntoView;
  };
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });

  it("brings the section into view for a selection, not for the empty hint", () => {
    const scrollIntoView = stubScrollIntoView();
    const view = renderWithState(<RightPanel />);
    expect(scrollIntoView).not.toHaveBeenCalled();
    view.unmount();

    renderWithState(
      <RightPanel />,
      withState(createInitialState(), {
        type: "select",
        selection: { kind: "product", productId: "coat-camel" },
      }),
    );
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(
      screen
        .getByRole("heading", { name: "Why is this here?" })
        .closest("section"),
    );
  });
});

describe("Not supported yet", () => {
  it("lists the unsupported sentences with their reason", () => {
    renderWithState(<RightPanel />);
    const item = EXAMPLES[0]?.ruleSet.unsupported[0];
    if (!item) throw new Error("no unsupported item");
    expect(screen.getByText(item.text)).toBeTruthy();
    expect(screen.getByText(item.reason)).toBeTruthy();
  });
});

describe("TopBar", () => {
  it("sets the mood and the camera preset, offering zones of the current format", () => {
    const view = renderWithState(<TopBar />);
    fireEvent.click(screen.getByRole("button", { name: "Evening" }));
    expect(view.state().mood).toBe("evening");

    fireEvent.click(screen.getByRole("button", { name: "Window" }));
    expect(view.state().cameraPreset).toBe("window");
    expect(screen.getByRole("button", { name: "Window" }).ariaPressed).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "Overview" })).toBeTruthy();
  });
});
