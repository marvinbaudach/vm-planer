import {
  FORMATS,
  STORE_FORMAT_IDS,
  type StoreFormatId,
} from "@vm-planner/core";
import { presetZones } from "../domain/preset-zones.ts";
import {
  appReducer,
  createInitialState,
  exampleById,
  MOODS,
  type AppAction,
  type AppState,
  type CameraPresetId,
  type Mood,
} from "./app-state.ts";

/** What `?format=`, `?mood=`, `?view=` and `?example=` asked for; absent or unknown values are left out. */
export type DeepLink = {
  formatId?: StoreFormatId;
  mood?: Mood;
  /** Raw: `overview`, a zone or a fixture id; only the format it is applied to can tell if it is valid. */
  view?: string;
  exampleId?: string;
};

const isOneOf = <T extends string>(
  options: readonly T[],
  value: string | null,
): value is T =>
  value !== null && (options as readonly string[]).includes(value);

/** Reads the four parameters from a URL search string (with or without the leading `?`). */
export function parseDeepLink(search: string): DeepLink {
  const params = new URLSearchParams(search);
  const format = params.get("format");
  const mood = params.get("mood");
  const view = params.get("view");
  const example = params.get("example");
  return {
    ...(isOneOf(STORE_FORMAT_IDS, format) ? { formatId: format } : {}),
    ...(isOneOf(MOODS, mood) ? { mood } : {}),
    ...(view !== null && view.length > 0 ? { view } : {}),
    ...(example !== null && exampleById(example) ? { exampleId: example } : {}),
  };
}

/** `view` as a camera preset of `formatId`, or undefined if that format has no such view. */
function presetFor(
  formatId: StoreFormatId,
  view: string,
): CameraPresetId | undefined {
  const format = FORMATS[formatId];
  if (view === "overview") return "overview";
  const zone = presetZones(format).find((candidate) => candidate === view);
  if (zone) return zone;
  return format.fixtures.some((fixture) => fixture.id === view)
    ? { kind: "fixture", fixtureId: view }
    : undefined;
}

/**
 * The initial state with the deep link applied through the reducer: example,
 * then format, mood and view (the view is checked against the final format).
 * The URL is read once; nothing keeps it in sync afterwards.
 */
export function initialStateFromSearch(search: string): AppState {
  const link = parseDeepLink(search);
  const state = createInitialState();
  const preset =
    link.view === undefined
      ? undefined
      : presetFor(link.formatId ?? state.formatId, link.view);
  const actions: AppAction[] = [
    ...(link.exampleId === undefined
      ? []
      : [{ type: "loadExample", exampleId: link.exampleId } as const]),
    ...(link.formatId === undefined
      ? []
      : [{ type: "setFormat", formatId: link.formatId } as const]),
    ...(link.mood === undefined
      ? []
      : [{ type: "setMood", mood: link.mood } as const]),
    ...(preset === undefined
      ? []
      : [{ type: "setCameraPreset", preset } as const]),
  ];
  return actions.reduce(appReducer, state);
}
