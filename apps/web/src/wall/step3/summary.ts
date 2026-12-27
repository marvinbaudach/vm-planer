import type { Fixture, Lang, Light, RenderVersion } from "@vm-planner/wall";
import { currentLang } from "../lang.ts";
import { SUMMARY_TEXT } from "./text.ts";

/** The formats of the page's language: de-CH and en-GB. */
const LOCALE: Readonly<Record<Lang, string>> = { de: "de-CH", en: "en-GB" };

const TIME_FORMAT: Readonly<Record<Lang, Intl.DateTimeFormat>> = {
  de: new Intl.DateTimeFormat(LOCALE.de, {
    hour: "2-digit",
    minute: "2-digit",
  }),
  en: new Intl.DateTimeFormat(LOCALE.en, {
    hour: "2-digit",
    minute: "2-digit",
  }),
};

/** The pieces on show: each occupied slot holds its quantity (a folded stack holds several). */
export function pieceCount(fixtures: readonly Fixture[]): number {
  return fixtures.reduce(
    (sum, fixture) =>
      sum +
      fixture.slots.reduce((pieces, slot) => pieces + (slot?.quantity ?? 0), 0),
    0,
  );
}

/** "2 Möbel, 5 Teile" ("2 fixtures, 5 pieces"). */
export function arrangementText(fixtures: readonly Fixture[]): string {
  return SUMMARY_TEXT[currentLang()].arrangement(
    fixtures.length,
    pieceCount(fixtures),
  );
}

/** "3500 K · 80 %", as the light controls of step 2 write it. */
export function lightText(light: Light): string {
  return SUMMARY_TEXT[currentLang()].light(light.kelvin, light.intensity);
}

/** The time of day of a version's `createdAt`, or the text itself when it is no date. */
export function versionTime(createdAt: string): string {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime())
    ? createdAt
    : TIME_FORMAT[currentLang()].format(date);
}

const pad2 = (value: number): string => String(value).padStart(2, "0");

/**
 * "promovideo-10-05.mp4" ("promo-video-10-05.mp4" in English): the local time of a version's
 * `createdAt`, "promovideo.mp4" when it is no date.
 */
export function videoFileName(createdAt: string): string {
  const date = new Date(createdAt);
  return SUMMARY_TEXT[currentLang()].videoFileName(
    Number.isNaN(date.getTime())
      ? ""
      : `-${pad2(date.getHours())}-${pad2(date.getMinutes())}`,
  );
}

const DATE_TIME_FORMAT: Readonly<Record<Lang, Intl.DateTimeFormat>> = {
  de: new Intl.DateTimeFormat(LOCALE.de, {
    dateStyle: "medium",
    timeStyle: "short",
  }),
  en: new Intl.DateTimeFormat(LOCALE.en, {
    dateStyle: "medium",
    timeStyle: "short",
  }),
};

/** The date and time of a version's `createdAt` ("25.11.2026, 10:00"), or the text itself when it is no date. */
export function versionDateTime(createdAt: string): string {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime())
    ? createdAt
    : DATE_TIME_FORMAT[currentLang()].format(date);
}

/** "1 Abweichung" or "3 Abweichungen". */
export function deviationsText(count: number): string {
  return SUMMARY_TEXT[currentLang()].deviations(count);
}

/** What a version's list entry says about its check and its corrections: «geprüft», «2 Abweichungen», «korrigiert». */
export function versionMarks(version: RenderVersion): string[] {
  const { check } = version;
  const t = SUMMARY_TEXT[currentLang()];
  return [
    ...(check === undefined
      ? []
      : [
          check.findings.length === 0
            ? t.checked
            : deviationsText(check.findings.length),
        ]),
    ...(version.corrected === true ? [t.corrected] : []),
  ];
}
