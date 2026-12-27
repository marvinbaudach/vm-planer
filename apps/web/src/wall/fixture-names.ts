import type { Finish, FixtureType, Lang } from "@vm-planner/wall";
import { currentLang } from "./lang.ts";

const fixtureDe: Readonly<Record<FixtureType, string>> = {
  rail: "Kleiderstange",
  mannequin: "Schaufensterpuppe",
  table: "Tisch",
  shelf: "Regal",
  cabinet: "Schrank",
};
const fixtureEn: typeof fixtureDe = {
  rail: "Rail",
  mannequin: "Mannequin",
  table: "Table",
  shelf: "Shelf",
  cabinet: "Cabinet",
};
export const FIXTURE_TEXT: Readonly<
  Record<Lang, Readonly<Record<FixtureType, string>>>
> = { de: fixtureDe, en: fixtureEn };

const finishDe: Readonly<Record<Finish, string>> = {
  black: "Schwarz",
  white: "Weiss",
  oak: "Eiche",
  brass: "Messing",
  chrome: "Chrom",
};
const finishEn: typeof finishDe = {
  black: "Black",
  white: "White",
  oak: "Oak",
  brass: "Brass",
  chrome: "Chrome",
};
export const FINISH_TEXT: Readonly<
  Record<Lang, Readonly<Record<Finish, string>>>
> = { de: finishDe, en: finishEn };

/** The name of a fixture type in the page's language, shared by the detected list and the sketch. */
export const fixtureTypeName = (type: FixtureType): string =>
  FIXTURE_TEXT[currentLang()][type];

/** The name of a finish in the page's language, the label of its swatch. */
export const finishName = (finish: Finish): string =>
  FINISH_TEXT[currentLang()][finish];
