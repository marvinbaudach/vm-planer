import {
  EXAMPLES,
  MAX_GUIDELINE_CHARS,
  type Example,
  type RuleSet,
  type StoreFormatId,
  type Zone,
} from "@vm-planner/core";

export const MOODS = ["boutique", "daylight", "evening"] as const;
export type Mood = (typeof MOODS)[number];

/** The detail view: an eye-level pose in front of one fixture. */
export type FixtureView = { kind: "fixture"; fixtureId: string };

/** `overview`, the zone whose fixtures the camera frames, or the detail view of one fixture. */
export type CameraPresetId = "overview" | Zone | FixtureView;

export function isFixtureView(preset: CameraPresetId): preset is FixtureView {
  return typeof preset === "object";
}

/** What the user picked in the scene or the collection; a mannequin click selects its look. */
export type Selection =
  { kind: "product"; productId: string } | { kind: "look"; lookId: string };

/** Where the current rules come from: a bundled example, or an API answer to `guideline`. */
export type RuleSource =
  | { kind: "example"; exampleId: string }
  | { kind: "api"; guideline: string; ruleSet: RuleSet };

/**
 * A loading request remembers the exact string it sent, so the applied
 * guideline is that string even if the editor changed meanwhile.
 */
export type RequestStatus =
  | { kind: "idle" }
  | { kind: "loading"; requestId: number; guideline: string }
  | { kind: "error"; message: string };

export type AppState = {
  readonly formatId: StoreFormatId;
  readonly ruleSource: RuleSource;
  /** The example whose button was pressed last; "Apply" compares the editor text with it. */
  readonly loadedExampleId: string;
  readonly editorText: string;
  readonly selection: Selection | null;
  /** The rule card under the pointer; its pieces are outlined in the scene. */
  readonly hoveredRuleId: string | null;
  /** The rule card holding keyboard focus; kept apart from the pointer so neither clears the other. */
  readonly focusedRuleId: string | null;
  /** The rule card pinned by a click; stays emphasised until released. */
  readonly pinnedRuleId: string | null;
  readonly mood: Mood;
  readonly cameraPreset: CameraPresetId;
  /** Counts camera requests, so choosing the active preset again re-frames the view. */
  readonly cameraRequest: number;
  readonly status: RequestStatus;
};

export type AppAction =
  | { type: "setFormat"; formatId: StoreFormatId }
  | { type: "loadExample"; exampleId: string }
  | { type: "setEditorText"; text: string }
  | { type: "requestStarted"; requestId: number; guideline: string }
  | { type: "requestSucceeded"; requestId: number; ruleSet: RuleSet }
  | { type: "requestFailed"; requestId: number; message: string }
  | { type: "dismissError" }
  | { type: "select"; selection: Selection | null }
  | { type: "hoverRule"; ruleId: string | null }
  | { type: "focusRule"; ruleId: string | null }
  /** Pins the rule, or releases it if it is the pinned one; a release also drops focus emphasis. */
  | { type: "togglePinRule"; ruleId: string }
  | { type: "releasePinnedRule" }
  | { type: "setMood"; mood: Mood }
  | { type: "setCameraPreset"; preset: CameraPresetId };

const INITIAL_EXAMPLE_ID = "colour-story";

export function exampleById(id: string): Example | undefined {
  return EXAMPLES.find((example) => example.id === id);
}

function requireExample(id: string): Example {
  const example = exampleById(id);
  if (!example) throw new Error(`Unknown example "${id}".`);
  return example;
}

/** Flagship, "Colour story" applied, Daylight, Overview camera. */
export function createInitialState(): AppState {
  const example = requireExample(INITIAL_EXAMPLE_ID);
  return {
    formatId: "flagship",
    ruleSource: { kind: "example", exampleId: example.id },
    loadedExampleId: example.id,
    editorText: example.guideline,
    selection: null,
    hoveredRuleId: null,
    focusedRuleId: null,
    pinnedRuleId: null,
    mood: "daylight",
    cameraPreset: "overview",
    cameraRequest: 0,
    status: { kind: "idle" },
  };
}

/** The text the current rules were resolved against, with those rules. */
export function appliedRules(state: AppState): {
  guideline: string;
  ruleSet: RuleSet;
} {
  const { ruleSource } = state;
  if (ruleSource.kind === "api") {
    return { guideline: ruleSource.guideline, ruleSet: ruleSource.ruleSet };
  }
  const example = requireExample(ruleSource.exampleId);
  return { guideline: example.guideline, ruleSet: example.ruleSet };
}

/** The rule whose pieces the scene outlines: pointer, then focus, then the pinned card. */
export function emphasisedRuleId(
  state: Pick<AppState, "hoveredRuleId" | "focusedRuleId" | "pinnedRuleId">,
): string | null {
  return state.hoveredRuleId ?? state.focusedRuleId ?? state.pinnedRuleId;
}

export type ApplyPlan = "blocked" | "bundle" | "request";

/**
 * What "Apply guideline" does. The comparison with the loaded example is
 * exact: a single added space is a changed text and goes to the API.
 */
export function applyPlan(state: AppState): ApplyPlan {
  const { editorText } = state;
  if (
    state.status.kind === "loading" ||
    editorText.trim().length === 0 ||
    editorText.length > MAX_GUIDELINE_CHARS
  ) {
    return "blocked";
  }
  const loaded = exampleById(state.loadedExampleId);
  return loaded?.guideline === editorText ? "bundle" : "request";
}

/** The loading status of request `requestId`, or undefined if it was superseded. */
function loadingOf(
  state: AppState,
  requestId: number,
): Extract<RequestStatus, { kind: "loading" }> | undefined {
  const { status } = state;
  return status.kind === "loading" && status.requestId === requestId
    ? status
    : undefined;
}

/**
 * New rules (or a new format) make rule ids and fixture ids mean something
 * else: emphasis goes, and a detail view returns to the overview.
 */
function resetForNewRules(state: AppState): AppState {
  const leavesFixture = isFixtureView(state.cameraPreset);
  return {
    ...state,
    hoveredRuleId: null,
    focusedRuleId: null,
    pinnedRuleId: null,
    ...(leavesFixture
      ? { cameraPreset: "overview", cameraRequest: state.cameraRequest + 1 }
      : {}),
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "setFormat":
      if (action.formatId === state.formatId) return state;
      // Zone presets differ per format, so the camera starts over.
      return {
        ...resetForNewRules(state),
        formatId: action.formatId,
        cameraPreset: "overview",
        cameraRequest: state.cameraRequest + 1,
      };
    case "loadExample": {
      const example = exampleById(action.exampleId);
      if (!example) return state;
      // Re-applying the example that is already showing changes no rule, so
      // pin, hover and camera stay. Back to idle also supersedes any request
      // still in flight.
      const sameRules =
        state.ruleSource.kind === "example" &&
        state.ruleSource.exampleId === example.id;
      return {
        ...(sameRules ? state : resetForNewRules(state)),
        ruleSource: { kind: "example", exampleId: example.id },
        loadedExampleId: example.id,
        editorText: example.guideline,
        status: { kind: "idle" },
      };
    }
    case "setEditorText":
      return { ...state, editorText: action.text };
    case "requestStarted":
      return {
        ...state,
        status: {
          kind: "loading",
          requestId: action.requestId,
          guideline: action.guideline,
        },
      };
    case "requestSucceeded": {
      const loading = loadingOf(state, action.requestId);
      if (!loading) return state;
      return {
        ...resetForNewRules(state),
        ruleSource: {
          kind: "api",
          guideline: loading.guideline,
          ruleSet: action.ruleSet,
        },
        status: { kind: "idle" },
      };
    }
    case "requestFailed":
      // The current arrangement stays: only the status changes.
      if (!loadingOf(state, action.requestId)) return state;
      return { ...state, status: { kind: "error", message: action.message } };
    case "dismissError":
      return state.status.kind === "error"
        ? { ...state, status: { kind: "idle" } }
        : state;
    case "select":
      return { ...state, selection: action.selection };
    case "hoverRule":
      return action.ruleId === state.hoveredRuleId
        ? state
        : { ...state, hoveredRuleId: action.ruleId };
    case "focusRule":
      return action.ruleId === state.focusedRuleId
        ? state
        : { ...state, focusedRuleId: action.ruleId };
    case "togglePinRule":
      // Releasing also drops the focus emphasis, or a keyboard release
      // (Enter on the focused card) would leave the outline up.
      return state.pinnedRuleId === action.ruleId
        ? { ...state, pinnedRuleId: null, focusedRuleId: null }
        : { ...state, pinnedRuleId: action.ruleId };
    case "releasePinnedRule":
      return state.pinnedRuleId === null
        ? state
        : { ...state, pinnedRuleId: null, focusedRuleId: null };
    case "setMood":
      return { ...state, mood: action.mood };
    case "setCameraPreset":
      return {
        ...state,
        cameraPreset: action.preset,
        cameraRequest: state.cameraRequest + 1,
      };
  }
}
