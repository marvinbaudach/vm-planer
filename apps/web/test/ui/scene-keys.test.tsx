import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { walkthroughOrder } from "../../src/scene/camera/walkthrough.ts";
import {
  appReducer,
  createInitialState,
  type AppAction,
  type AppState,
} from "../../src/state/app-state.ts";
import { keyAction, type KeyInput } from "../../src/ui/scene-keys.ts";
import { SceneKeys } from "../../src/ui/SceneKeys.tsx";
import { FORMATS } from "@vm-planner/core";
import { renderWithState } from "../helpers/render.tsx";

afterEach(cleanup);

const withState = (state: AppState, ...actions: AppAction[]) =>
  actions.reduce(appReducer, state);

const order = walkthroughOrder(FORMATS.flagship);
const second = order[1] ?? "";
const first = order[0] ?? "";
const inDetail = withState(createInitialState(), {
  type: "setCameraPreset",
  preset: { kind: "fixture", fixtureId: second },
});
const pinned = withState(createInitialState(), {
  type: "togglePinRule",
  ruleId: "r1",
});
const pinnedInDetail = withState(pinned, {
  type: "setCameraPreset",
  preset: { kind: "fixture", fixtureId: second },
});

const press = (key: string, extra: Partial<KeyboardEventInit> = {}) =>
  new KeyboardEvent("keydown", { key, ...extra });

describe("keyAction", () => {
  it("Esc in the detail view returns to the overview and does not release the pin", () => {
    expect(keyAction(pinnedInDetail, press("Escape"))).toEqual({
      type: "setCameraPreset",
      preset: "overview",
    });
  });

  it("Esc elsewhere releases a pinned card, and does nothing with none", () => {
    expect(keyAction(pinned, press("Escape"))).toEqual({
      type: "releasePinnedRule",
    });
    expect(keyAction(createInitialState(), press("Escape"))).toBeNull();
  });

  it("steps to the next and previous fixture with the arrow keys in the detail view", () => {
    expect(keyAction(inDetail, press("ArrowRight"))).toEqual({
      type: "setCameraPreset",
      preset: { kind: "fixture", fixtureId: order[2] },
    });
    expect(keyAction(inDetail, press("ArrowLeft"))).toEqual({
      type: "setCameraPreset",
      preset: { kind: "fixture", fixtureId: first },
    });
  });

  it("ignores the arrow keys outside the detail view", () => {
    expect(keyAction(createInitialState(), press("ArrowRight"))).toBeNull();
    expect(
      keyAction(
        withState(createInitialState(), {
          type: "setCameraPreset",
          preset: "wall-back",
        }),
        press("ArrowLeft"),
      ),
    ).toBeNull();
  });

  it("ignores the arrow keys with a modifier and other keys", () => {
    expect(
      keyAction(inDetail, press("ArrowRight", { ctrlKey: true })),
    ).toBeNull();
    expect(
      keyAction(inDetail, press("ArrowRight", { altKey: true })),
    ).toBeNull();
    expect(
      keyAction(inDetail, press("ArrowRight", { metaKey: true })),
    ).toBeNull();
    expect(keyAction(inDetail, press("a"))).toBeNull();
  });
});

describe("keyAction guards", () => {
  const input = (key: string, extra: Partial<KeyInput> = {}): KeyInput => ({
    key,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    defaultPrevented: false,
    isComposing: false,
    target: null,
    ...extra,
  });

  it("Esc does nothing in an editable field, in either view", () => {
    const field = document.createElement("textarea");
    for (const state of [pinned, pinnedInDetail]) {
      expect(keyAction(state, input("Escape", { target: field }))).toBeNull();
    }
    const editable = document.createElement("div");
    // jsdom does not implement isContentEditable, so state it.
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(keyAction(pinned, input("Escape", { target: editable }))).toBeNull();
    // A button is not a field: Esc still releases the pin from there.
    expect(
      keyAction(
        pinned,
        input("Escape", { target: document.createElement("button") }),
      ),
    ).toEqual({ type: "releasePinnedRule" });
  });

  it("does nothing while composing or when the press was already handled", () => {
    for (const key of ["Escape", "ArrowRight"]) {
      expect(
        keyAction(pinnedInDetail, input(key, { isComposing: true })),
      ).toBeNull();
      expect(
        keyAction(pinnedInDetail, input(key, { defaultPrevented: true })),
      ).toBeNull();
      expect(keyAction(pinnedInDetail, input(key))).not.toBeNull();
    }
  });
});

describe("SceneKeys", () => {
  it("leaves Esc typed in a text field alone, and honours a prevented press", () => {
    const view = renderWithState(
      <>
        <SceneKeys />
        <textarea aria-label="Guideline" />
      </>,
      pinnedInDetail,
    );
    fireEvent.keyDown(screen.getByLabelText("Guideline"), { key: "Escape" });
    expect(view.state().cameraPreset).toEqual({
      kind: "fixture",
      fixtureId: second,
    });
    const handled = new KeyboardEvent("keydown", {
      key: "Escape",
      cancelable: true,
      bubbles: true,
    });
    handled.preventDefault();
    document.dispatchEvent(handled);
    expect(view.state().cameraPreset).toEqual({
      kind: "fixture",
      fixtureId: second,
    });
  });

  it("gives one press one effect: Esc leaves the detail view first, then releases the pin", () => {
    const view = renderWithState(<SceneKeys />, pinnedInDetail);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(view.state().cameraPreset).toBe("overview");
    expect(view.state().pinnedRuleId).toBe("r1");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(view.state().cameraPreset).toBe("overview");
    expect(view.state().pinnedRuleId).toBeNull();
  });

  it("steps with the arrow keys, but not while typing in a text field", () => {
    const view = renderWithState(
      <>
        <SceneKeys />
        <textarea aria-label="Guideline" />
        <input aria-label="Name" />
      </>,
      inDetail,
    );
    fireEvent.keyDown(screen.getByLabelText("Guideline"), {
      key: "ArrowRight",
    });
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "ArrowLeft" });
    expect(view.state().cameraPreset).toEqual({
      kind: "fixture",
      fixtureId: second,
    });
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(view.state().cameraPreset).toEqual({
      kind: "fixture",
      fixtureId: order[2],
    });
  });

  it("stops listening when it unmounts", () => {
    const view = renderWithState(<SceneKeys />, pinned);
    view.unmount();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(view.state().pinnedRuleId).toBe("r1");
  });
});
