import { EXAMPLES, type RuleSet } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  appliedRules,
  appReducer,
  applyPlan,
  createInitialState,
  emphasisedRuleId,
  isFixtureView,
  type AppAction,
  type AppState,
} from "../../src/state/app-state.ts";

const EMPTY_RULES: RuleSet = { rules: [], unsupported: [] };

function run(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function example(id: string) {
  const found = EXAMPLES.find((e) => e.id === id);
  if (!found) throw new Error(`no example ${id}`);
  return found;
}

describe("initial state", () => {
  it("is Flagship, Colour story applied, Daylight, Overview", () => {
    const state = createInitialState();
    expect(state.formatId).toBe("flagship");
    expect(state.ruleSource).toEqual({
      kind: "example",
      exampleId: "colour-story",
    });
    expect(state.editorText).toBe(example("colour-story").guideline);
    expect(state.mood).toBe("daylight");
    expect(state.cameraPreset).toBe("overview");
    expect(state.selection).toBeNull();
    expect(state.status).toEqual({ kind: "idle" });
  });

  it("applies the bundled rules of the example", () => {
    const applied = appliedRules(createInitialState());
    expect(applied.guideline).toBe(example("colour-story").guideline);
    expect(applied.ruleSet).toBe(example("colour-story").ruleSet);
  });
});

describe("format, mood, camera, selection", () => {
  it("switching the format resets the camera and keeps the selection", () => {
    const selection = { kind: "product", productId: "coat-camel" } as const;
    const state = run(
      createInitialState(),
      { type: "select", selection },
      { type: "setCameraPreset", preset: "window" },
      { type: "setFormat", formatId: "store" },
    );
    expect(state.formatId).toBe("store");
    expect(state.cameraPreset).toBe("overview");
    expect(state.selection).toEqual(selection);
  });

  it("returns the same state when the format does not change", () => {
    const state = createInitialState();
    expect(appReducer(state, { type: "setFormat", formatId: "flagship" })).toBe(
      state,
    );
  });

  it("sets mood and camera preset and selection, and clears the selection", () => {
    const state = run(
      createInitialState(),
      { type: "setMood", mood: "evening" },
      { type: "setCameraPreset", preset: "center" },
      { type: "select", selection: { kind: "look", lookId: "look-city" } },
    );
    expect(state.mood).toBe("evening");
    expect(state.cameraPreset).toBe("center");
    expect(state.selection).toEqual({ kind: "look", lookId: "look-city" });
    expect(
      appReducer(state, { type: "select", selection: null }).selection,
    ).toBeNull();
  });

  it("does not mutate the previous state", () => {
    const before = createInitialState();
    const snapshot = structuredClone(before);
    appReducer(before, { type: "setMood", mood: "daylight" });
    expect(before).toEqual(snapshot);
  });
});

describe("examples", () => {
  it("loads text and bundled rules at once, without a request", () => {
    const state = run(createInitialState(), {
      type: "loadExample",
      exampleId: "category-story",
    });
    expect(state.editorText).toBe(example("category-story").guideline);
    expect(state.ruleSource).toEqual({
      kind: "example",
      exampleId: "category-story",
    });
    expect(state.loadedExampleId).toBe("category-story");
    expect(state.status).toEqual({ kind: "idle" });
  });

  it("ignores an unknown example id", () => {
    const state = createInitialState();
    expect(appReducer(state, { type: "loadExample", exampleId: "nope" })).toBe(
      state,
    );
  });
});

describe("API requests", () => {
  const started = (text: string, requestId = 1): AppAction => ({
    type: "requestStarted",
    requestId,
    guideline: text,
  });

  it("keeps the string that was sent, not the editor text at arrival", () => {
    const state = run(
      createInitialState(),
      { type: "setEditorText", text: "Sent text." },
      started("Sent text."),
      { type: "setEditorText", text: "Typed meanwhile." },
      { type: "requestSucceeded", requestId: 1, ruleSet: EMPTY_RULES },
    );
    expect(state.ruleSource).toEqual({
      kind: "api",
      guideline: "Sent text.",
      ruleSet: EMPTY_RULES,
    });
    expect(state.editorText).toBe("Typed meanwhile.");
    expect(state.status).toEqual({ kind: "idle" });
    expect(appliedRules(state).guideline).toBe("Sent text.");
  });

  it("keeps the current rules on failure and records the message", () => {
    const before = createInitialState();
    const state = run(before, started("x"), {
      type: "requestFailed",
      requestId: 1,
      message: "Nope.",
    });
    expect(state.ruleSource).toBe(before.ruleSource);
    expect(state.status).toEqual({ kind: "error", message: "Nope." });
  });

  it("drops a result that a newer request superseded", () => {
    const state = run(
      createInitialState(),
      started("first", 1),
      started("second", 2),
      { type: "requestSucceeded", requestId: 1, ruleSet: EMPTY_RULES },
    );
    expect(state.ruleSource.kind).toBe("example");
    expect(state.status).toEqual({
      kind: "loading",
      requestId: 2,
      guideline: "second",
    });
  });

  it("drops a late result after an example button was pressed", () => {
    const state = run(
      createInitialState(),
      started("slow", 1),
      { type: "loadExample", exampleId: "quiet-luxury" },
      { type: "requestSucceeded", requestId: 1, ruleSet: EMPTY_RULES },
      { type: "requestFailed", requestId: 1, message: "late" },
    );
    expect(state.ruleSource).toEqual({
      kind: "example",
      exampleId: "quiet-luxury",
    });
    expect(state.status).toEqual({ kind: "idle" });
  });

  it("dismisses an error and leaves other statuses alone", () => {
    const failed = run(createInitialState(), started("x"), {
      type: "requestFailed",
      requestId: 1,
      message: "Nope.",
    });
    expect(appReducer(failed, { type: "dismissError" }).status).toEqual({
      kind: "idle",
    });
    const loading = run(createInitialState(), started("x"));
    expect(appReducer(loading, { type: "dismissError" })).toBe(loading);
  });
});

describe("applyPlan", () => {
  const withText = (text: string): AppState => ({
    ...createInitialState(),
    editorText: text,
  });

  it("re-applies the bundle for the loaded example's exact text", () => {
    expect(applyPlan(createInitialState())).toBe("bundle");
  });

  it("goes to the API after a one-space edit", () => {
    const text = `${example("colour-story").guideline} `;
    expect(applyPlan(withText(text))).toBe("request");
  });

  it("compares with the loaded example, not with every example", () => {
    expect(applyPlan(withText(example("category-story").guideline))).toBe(
      "request",
    );
  });

  it("is blocked for blank text, over-long text and while loading", () => {
    expect(applyPlan(withText("   \n"))).toBe("blocked");
    expect(applyPlan(withText("a".repeat(2001)))).toBe("blocked");
    const loading = run(withText("Some text."), {
      type: "requestStarted",
      requestId: 1,
      guideline: "Some text.",
    });
    expect(applyPlan(loading)).toBe("blocked");
  });
});

describe("camera requests", () => {
  it("counts every preset request, so the active preset can be chosen again", () => {
    const first = appReducer(createInitialState(), {
      type: "setCameraPreset",
      preset: "center",
    });
    const second = appReducer(first, {
      type: "setCameraPreset",
      preset: "center",
    });
    expect(createInitialState().cameraRequest).toBe(0);
    expect(first.cameraRequest).toBe(1);
    expect(second.cameraRequest).toBe(2);
  });

  it("counts a format switch, which re-frames the camera even from the overview", () => {
    const state = appReducer(createInitialState(), {
      type: "setFormat",
      formatId: "store",
    });
    expect(state.cameraPreset).toBe("overview");
    expect(state.cameraRequest).toBe(1);
  });
});

describe("rule emphasis", () => {
  it("hovers a rule and clears it, returning the same state when nothing changes", () => {
    const hovered = appReducer(createInitialState(), {
      type: "hoverRule",
      ruleId: "r2",
    });
    expect(hovered.hoveredRuleId).toBe("r2");
    expect(appReducer(hovered, { type: "hoverRule", ruleId: "r2" })).toBe(
      hovered,
    );
    expect(
      appReducer(hovered, { type: "hoverRule", ruleId: null }).hoveredRuleId,
    ).toBeNull();
  });

  it("tracks focus apart from the pointer, so neither clears the other", () => {
    const state = run(
      createInitialState(),
      { type: "focusRule", ruleId: "r1" },
      { type: "hoverRule", ruleId: "r2" },
      { type: "hoverRule", ruleId: null },
    );
    expect(state.focusedRuleId).toBe("r1");
    expect(emphasisedRuleId(state)).toBe("r1");
    expect(appReducer(state, { type: "focusRule", ruleId: "r1" })).toBe(state);
    expect(
      appReducer(state, { type: "focusRule", ruleId: null }).focusedRuleId,
    ).toBeNull();
    const both = appReducer(state, { type: "hoverRule", ruleId: "r2" });
    expect(emphasisedRuleId(both)).toBe("r2");
    expect(
      emphasisedRuleId(appReducer(both, { type: "hoverRule", ruleId: null })),
    ).toBe("r1");
  });

  it("drops the focus emphasis when the pin is released, by toggle or Esc", () => {
    const pinnedFocused = run(
      createInitialState(),
      { type: "focusRule", ruleId: "r1" },
      { type: "togglePinRule", ruleId: "r1" },
    );
    expect(emphasisedRuleId(pinnedFocused)).toBe("r1");
    const toggled = appReducer(pinnedFocused, {
      type: "togglePinRule",
      ruleId: "r1",
    });
    expect(emphasisedRuleId(toggled)).toBeNull();
    const released = appReducer(pinnedFocused, { type: "releasePinnedRule" });
    expect(emphasisedRuleId(released)).toBeNull();
    // Moving the pin to another card keeps the focus where it is.
    expect(
      appReducer(pinnedFocused, { type: "togglePinRule", ruleId: "r2" })
        .focusedRuleId,
    ).toBe("r1");
  });

  it("pins a rule, switches the pin to another and releases it on a second click", () => {
    const pinned = appReducer(createInitialState(), {
      type: "togglePinRule",
      ruleId: "r1",
    });
    expect(pinned.pinnedRuleId).toBe("r1");
    expect(
      appReducer(pinned, { type: "togglePinRule", ruleId: "r2" }).pinnedRuleId,
    ).toBe("r2");
    expect(
      appReducer(pinned, { type: "togglePinRule", ruleId: "r1" }).pinnedRuleId,
    ).toBeNull();
  });

  it("releases the pin with Esc and ignores the release when nothing is pinned", () => {
    const initial = createInitialState();
    expect(appReducer(initial, { type: "releasePinnedRule" })).toBe(initial);
    const pinned = appReducer(initial, { type: "togglePinRule", ruleId: "r1" });
    expect(
      appReducer(pinned, { type: "releasePinnedRule" }).pinnedRuleId,
    ).toBeNull();
  });

  it("emphasises the hovered rule over the pinned one", () => {
    const state = run(
      createInitialState(),
      { type: "togglePinRule", ruleId: "r1" },
      { type: "hoverRule", ruleId: "r3" },
    );
    expect(emphasisedRuleId(state)).toBe("r3");
    expect(
      emphasisedRuleId(appReducer(state, { type: "hoverRule", ruleId: null })),
    ).toBe("r1");
    expect(emphasisedRuleId(createInitialState())).toBeNull();
  });

  it("keeps emphasis when the selection, mood or camera change", () => {
    const state = run(
      createInitialState(),
      { type: "togglePinRule", ruleId: "r1" },
      { type: "hoverRule", ruleId: "r2" },
      { type: "focusRule", ruleId: "r3" },
      { type: "select", selection: { kind: "look", lookId: "look-city" } },
      { type: "setMood", mood: "evening" },
      { type: "setCameraPreset", preset: "center" },
    );
    expect(state.pinnedRuleId).toBe("r1");
    expect(state.hoveredRuleId).toBe("r2");
    expect(state.focusedRuleId).toBe("r3");
  });

  it("resets emphasis when the format or the rules change", () => {
    const emphasised = run(
      createInitialState(),
      { type: "togglePinRule", ruleId: "r1" },
      { type: "hoverRule", ruleId: "r2" },
      { type: "focusRule", ruleId: "r3" },
    );
    const cleared = (state: AppState) => [
      state.pinnedRuleId,
      state.hoveredRuleId,
      state.focusedRuleId,
    ];
    expect(
      cleared(appReducer(emphasised, { type: "setFormat", formatId: "store" })),
    ).toEqual([null, null, null]);
    expect(
      cleared(
        appReducer(emphasised, {
          type: "loadExample",
          exampleId: "quiet-luxury",
        }),
      ),
    ).toEqual([null, null, null]);
    const answered = run(
      emphasised,
      { type: "requestStarted", requestId: 1, guideline: "x" },
      { type: "requestSucceeded", requestId: 1, ruleSet: EMPTY_RULES },
    );
    expect(cleared(answered)).toEqual([null, null, null]);
  });

  it("keeps emphasis and camera when the showing example is applied again", () => {
    const state = run(
      createInitialState(),
      { type: "togglePinRule", ruleId: "r1" },
      { type: "hoverRule", ruleId: "r2" },
      {
        type: "setCameraPreset",
        preset: { kind: "fixture", fixtureId: "window-mq" },
      },
      { type: "setEditorText", text: "edited" },
    );
    const again = appReducer(state, {
      type: "loadExample",
      exampleId: "colour-story",
    });
    expect(again.pinnedRuleId).toBe("r1");
    expect(again.hoveredRuleId).toBe("r2");
    expect(again.cameraPreset).toEqual(state.cameraPreset);
    expect(again.cameraRequest).toBe(state.cameraRequest);
    // The editor still snaps back to the example text, and the status resets.
    expect(again.editorText).toBe(createInitialState().editorText);
    expect(again.status).toEqual({ kind: "idle" });
  });

  it("resets emphasis when API rules are replaced by the example they came from", () => {
    const fromApi = run(
      createInitialState(),
      { type: "requestStarted", requestId: 1, guideline: "x" },
      { type: "requestSucceeded", requestId: 1, ruleSet: EMPTY_RULES },
      { type: "togglePinRule", ruleId: "r1" },
    );
    const back = appReducer(fromApi, {
      type: "loadExample",
      exampleId: "colour-story",
    });
    expect(back.ruleSource).toEqual({
      kind: "example",
      exampleId: "colour-story",
    });
    expect(back.pinnedRuleId).toBeNull();
  });

  it("keeps emphasis when a superseded request result is dropped", () => {
    const state = run(
      createInitialState(),
      { type: "togglePinRule", ruleId: "r1" },
      { type: "requestSucceeded", requestId: 9, ruleSet: EMPTY_RULES },
    );
    expect(state.pinnedRuleId).toBe("r1");
  });
});

describe("fixture view", () => {
  const fixtureView = {
    type: "setCameraPreset",
    preset: { kind: "fixture", fixtureId: "window-mq" },
  } as const;

  it("is a camera preset and counts as a camera request", () => {
    const state = appReducer(createInitialState(), fixtureView);
    expect(state.cameraPreset).toEqual({
      kind: "fixture",
      fixtureId: "window-mq",
    });
    expect(isFixtureView(state.cameraPreset)).toBe(true);
    expect(isFixtureView("overview")).toBe(false);
    expect(isFixtureView("center")).toBe(false);
    expect(state.cameraRequest).toBe(1);
  });

  it("returns to the overview when the format or the rules change", () => {
    const inFixture = appReducer(createInitialState(), fixtureView);
    for (const action of [
      { type: "setFormat", formatId: "store" },
      { type: "loadExample", exampleId: "quiet-luxury" },
    ] as const) {
      const after = appReducer(inFixture, action);
      expect(after.cameraPreset).toBe("overview");
      expect(after.cameraRequest).toBeGreaterThan(inFixture.cameraRequest);
    }
    const answered = run(
      inFixture,
      { type: "requestStarted", requestId: 1, guideline: "x" },
      { type: "requestSucceeded", requestId: 1, ruleSet: EMPTY_RULES },
    );
    expect(answered.cameraPreset).toBe("overview");
  });

  it("leaves a zone preset alone when the rules change", () => {
    const inZone = appReducer(createInitialState(), {
      type: "setCameraPreset",
      preset: "center",
    });
    const after = appReducer(inZone, {
      type: "loadExample",
      exampleId: "quiet-luxury",
    });
    expect(after.cameraPreset).toBe("center");
    expect(after.cameraRequest).toBe(inZone.cameraRequest);
  });
});
