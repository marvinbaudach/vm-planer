import type { ApiErrorCode } from "./api.ts";
import { currentLang } from "./lang.ts";

/** An API code or one the page raises itself. */
export type WallErrorCode =
  ApiErrorCode | "storage" | "read" | "sample_unavailable" | "sample_damaged";

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
/** From here a wait is told in hours: «in 90 Minuten» is a number nobody counts down. */
const HOURS_FROM_MINUTES = 90;

type Messages = Readonly<Partial<Record<WallErrorCode, string>>>;

const de = {
  fallback: "Das hat nicht geklappt.",
  messages: {
    photo_too_large: "Das Foto ist zu gross. Höchstens 20 MB und 25 Megapixel.",
    unsupported_photo:
      "Dieses Format geht nicht. Bitte ein JPG oder PNG wählen.",
    unauthorized: "Kein Zugang. Bitte den Zugangslink erneut öffnen.",
    content_rejected:
      "Der Bilddienst hat das Foto abgelehnt. Bitte ein anderes Foto wählen.",
    model_failed: "Der KI-Dienst hat einen Fehler gemeldet.",
    model_timeout: "Der KI-Dienst hat nicht rechtzeitig geantwortet.",
    not_configured:
      "Dieser Dienst ist auf diesem Server noch nicht eingerichtet.",
    network: "Keine Verbindung zum Server.",
    storage: "Der Browser kann das Foto nicht speichern.",
    read: "Der Browser kann das Foto nicht lesen.",
    sample_unavailable: "Das Beispiel konnte nicht geladen werden.",
    sample_damaged: "Die Beispieldateien sind beschädigt oder nicht lesbar.",
  },
  rateLimited: (wait: string) =>
    `Zu viele Anfragen. Bitte ${wait} nochmal versuchen.`,
  waitHours: (hours: number) => `in etwa ${String(hours)} Stunden`,
  waitMinute: "in 1 Minute",
  waitMinutes: (minutes: number) => `in ${String(minutes)} Minuten`,
  clear: {
    not_configured: "Das Leeren ist auf diesem Server noch nicht eingerichtet.",
  },
  render: {
    not_configured: "Rendern ist nicht eingerichtet.",
    content_rejected:
      "Der Bilddienst hat den Render abgelehnt. Bitte den Aufbau ändern und nochmal versuchen.",
    read: "Der Browser kann die Skizze nicht zeichnen.",
  },
  video: {
    not_configured: "Das Promovideo ist auf diesem Server nicht eingerichtet.",
    content_rejected: "Der Videodienst hat den Render abgelehnt.",
    storage: "Der Browser kann das Video nicht speichern.",
  },
  check: {
    rate_limited: "Zu viele Prüfungen. Bitte später nochmal versuchen.",
    not_configured: "Die Prüfung ist auf diesem Server nicht eingerichtet.",
    storage: "Der Browser kann das Bild des Renders nicht lesen.",
    read: "Der Browser kann die Skizze nicht zeichnen.",
  },
};

const en: typeof de = {
  fallback: "That did not work.",
  messages: {
    photo_too_large: "The photo is too large. 20 MB and 25 megapixels at most.",
    unsupported_photo: "This format does not work. Please choose a JPG or PNG.",
    unauthorized: "No access. Please open the access link again.",
    content_rejected:
      "The image service rejected the photo. Please choose another photo.",
    model_failed: "The AI service reported an error.",
    model_timeout: "The AI service did not answer in time.",
    not_configured: "This service is not set up on this server yet.",
    network: "No connection to the server.",
    storage: "The browser cannot save the photo.",
    read: "The browser cannot read the photo.",
    sample_unavailable: "The example could not be loaded.",
    sample_damaged: "The example files are damaged or unreadable.",
  },
  rateLimited: (wait) => `Too many requests. Please try again ${wait}.`,
  waitHours: (hours) => `in about ${String(hours)} hours`,
  waitMinute: "in 1 minute",
  waitMinutes: (minutes) => `in ${String(minutes)} minutes`,
  clear: {
    not_configured: "Clearing is not set up on this server yet.",
  },
  render: {
    not_configured: "Rendering is not set up.",
    content_rejected:
      "The image service rejected the render. Please change the layout and try again.",
    read: "The browser cannot draw the sketch.",
  },
  video: {
    not_configured: "The promo video is not set up on this server.",
    content_rejected: "The video service rejected the render.",
    storage: "The browser cannot save the video.",
  },
  check: {
    rate_limited: "Too many checks. Please try again later.",
    not_configured: "The check is not set up on this server.",
    storage: "The browser cannot read the image of the render.",
    read: "The browser cannot draw the sketch.",
  },
};

export const MESSAGES_TEXT = { de, en };

/** How long to wait, in words: a minute, minutes, and from 90 minutes on about so many hours. */
function waitText(retryAfterSeconds: number | undefined): string {
  const t = MESSAGES_TEXT[currentLang()];
  const minutes = Math.max(
    1,
    Math.ceil((retryAfterSeconds ?? 0) / SECONDS_PER_MINUTE),
  );
  if (minutes >= HOURS_FROM_MINUTES) {
    return t.waitHours(Math.round(minutes / MINUTES_PER_HOUR));
  }
  return minutes === 1 ? t.waitMinute : t.waitMinutes(minutes);
}

/** The error line for a code; a rate limit names how long to wait, at least a minute. */
export function errorMessage(
  code: WallErrorCode,
  retryAfterSeconds?: number,
): string {
  const t = MESSAGES_TEXT[currentLang()];
  if (code === "rate_limited") {
    return t.rateLimited(waitText(retryAfterSeconds));
  }
  const messages: Messages = t.messages;
  return messages[code] ?? t.fallback;
}

/** The error line for clearing the area: the codes that read differently there, else `errorMessage`. */
export function clearErrorMessage(
  code: WallErrorCode,
  retryAfterSeconds?: number,
): string {
  const messages: Messages = MESSAGES_TEXT[currentLang()].clear;
  return messages[code] ?? errorMessage(code, retryAfterSeconds);
}

/** The error line for a render: the codes that read differently there, else `errorMessage`. */
export function renderErrorMessage(
  code: WallErrorCode,
  retryAfterSeconds?: number,
): string {
  const messages: Messages = MESSAGES_TEXT[currentLang()].render;
  return messages[code] ?? errorMessage(code, retryAfterSeconds);
}

/** The error line for a promo video: the codes that read differently there, else `errorMessage`. */
export function videoErrorMessage(
  code: WallErrorCode,
  retryAfterSeconds?: number,
): string {
  const messages: Messages = MESSAGES_TEXT[currentLang()].video;
  return messages[code] ?? errorMessage(code, retryAfterSeconds);
}

/** The reason a render check failed: the codes that read differently there, else `errorMessage`. */
export function checkErrorMessage(
  code: WallErrorCode,
  retryAfterSeconds?: number,
): string {
  const messages: Messages = MESSAGES_TEXT[currentLang()].check;
  return messages[code] ?? errorMessage(code, retryAfterSeconds);
}
