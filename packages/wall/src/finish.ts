import type { Finish, FixtureType, Origin } from "./vocab.ts";

/** The colour of a finish in the sketch, as `#rrggbb`. */
export const FINISH_SWATCH: Readonly<Record<Finish, string>> = {
  black: "#1d1c1b",
  white: "#f1eee8",
  oak: "#c9a878",
  brass: "#b8964f",
  chrome: "#c4c8cc",
};

/** The types that can carry a finish: the others keep the look they have. */
export const FINISHABLE_TYPES: readonly FixtureType[] = [
  "rail",
  "table",
  "shelf",
];

/**
 * Only an added rail, table or shelf can carry a finish: a fixture from the photo keeps the look
 * it has there, and the mannequin's prompt is not recoloured in passing.
 */
export function canFinish(fixture: {
  readonly type: FixtureType;
  readonly origin: Origin;
}): boolean {
  return fixture.origin === "added" && FINISHABLE_TYPES.includes(fixture.type);
}
