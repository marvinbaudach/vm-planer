import { FORMATS } from "@vm-planner/core";
import { stepFixture } from "../scene/camera/walkthrough.ts";
import {
  isFixtureView,
  type AppAction,
  type AppState,
} from "../state/app-state.ts";

/** The parts of a `KeyboardEvent` that `keyAction` reads. */
export type KeyInput = {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  /** Set when something else already handled the press. */
  defaultPrevented: boolean;
  /** Set while an input method composes text (the key belongs to the composition). */
  isComposing: boolean;
  target: EventTarget | null;
};

/** Arrow keys move the caret and the choice, and Esc closes or cancels, in these: the scene leaves them alone. */
function isEditing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

/**
 * The one place that decides what a key does, so two listeners can never both
 * fire on one press. `Esc` has one effect: in the detail view it returns to
 * the overview and leaves a pinned card pinned, otherwise it releases the
 * pinned card. Left and right step through the fixtures, only in the detail
 * view. Neither reacts while typing in a field, while an input method
 * composes, or to a press that was already handled. Null when the key does
 * nothing.
 */
export function keyAction(state: AppState, event: KeyInput): AppAction | null {
  const { cameraPreset } = state;
  if (event.defaultPrevented || event.isComposing) return null;
  if (event.key === "Escape") {
    if (isEditing(event.target)) return null;
    if (isFixtureView(cameraPreset)) {
      return { type: "setCameraPreset", preset: "overview" };
    }
    return state.pinnedRuleId === null ? null : { type: "releasePinnedRule" };
  }
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return null;
  if (!isFixtureView(cameraPreset)) return null;
  if (event.ctrlKey || event.altKey || event.metaKey) return null;
  if (isEditing(event.target)) return null;
  const fixtureId = stepFixture(
    FORMATS[state.formatId],
    cameraPreset.fixtureId,
    event.key === "ArrowRight" ? 1 : -1,
  );
  return fixtureId === null
    ? null
    : { type: "setCameraPreset", preset: { kind: "fixture", fixtureId } };
}
