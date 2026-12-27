import { describe, expect, it } from "vitest";
import {
  checkErrorMessage,
  clearErrorMessage,
  errorMessage,
  videoErrorMessage,
} from "../../src/wall/messages.ts";

describe("errorMessage", () => {
  it.each([
    [
      "photo_too_large",
      "Das Foto ist zu gross. Höchstens 20 MB und 25 Megapixel.",
    ],
    [
      "unsupported_photo",
      "Dieses Format geht nicht. Bitte ein JPG oder PNG wählen.",
    ],
    ["unauthorized", "Kein Zugang. Bitte den Zugangslink erneut öffnen."],
    [
      "content_rejected",
      "Der Bilddienst hat das Foto abgelehnt. Bitte ein anderes Foto wählen.",
    ],
    ["model_failed", "Der KI-Dienst hat einen Fehler gemeldet."],
    ["model_timeout", "Der KI-Dienst hat nicht rechtzeitig geantwortet."],
    [
      "not_configured",
      "Dieser Dienst ist auf diesem Server noch nicht eingerichtet.",
    ],
    ["network", "Keine Verbindung zum Server."],
    ["storage", "Der Browser kann das Foto nicht speichern."],
    ["read", "Der Browser kann das Foto nicht lesen."],
    ["sample_unavailable", "Das Beispiel konnte nicht geladen werden."],
    [
      "sample_damaged",
      "Die Beispieldateien sind beschädigt oder nicht lesbar.",
    ],
    ["internal", "Das hat nicht geklappt."],
    ["invalid_input", "Das hat nicht geklappt."],
  ] as const)("says the text of %s", (code, text) => {
    expect(errorMessage(code)).toBe(text);
  });

  it("names the minutes of a rate limit, rounded up, at least one", () => {
    const text = (seconds?: number) => errorMessage("rate_limited", seconds);
    expect(text(540)).toBe(
      "Zu viele Anfragen. Bitte in 9 Minuten nochmal versuchen.",
    );
    expect(text(61)).toBe(
      "Zu viele Anfragen. Bitte in 2 Minuten nochmal versuchen.",
    );
    expect(text(5)).toBe(
      "Zu viele Anfragen. Bitte in 1 Minute nochmal versuchen.",
    );
    expect(text()).toBe(
      "Zu viele Anfragen. Bitte in 1 Minute nochmal versuchen.",
    );
    expect(text(60)).toBe(
      "Zu viele Anfragen. Bitte in 1 Minute nochmal versuchen.",
    );
  });

  it("tells a wait of 90 minutes and more in hours", () => {
    const text = (seconds: number) => errorMessage("rate_limited", seconds);
    expect(text(89 * 60)).toBe(
      "Zu viele Anfragen. Bitte in 89 Minuten nochmal versuchen.",
    );
    expect(text(90 * 60)).toBe(
      "Zu viele Anfragen. Bitte in etwa 2 Stunden nochmal versuchen.",
    );
    expect(text(3 * 3600)).toBe(
      "Zu viele Anfragen. Bitte in etwa 3 Stunden nochmal versuchen.",
    );
    expect(text(24 * 3600)).toBe(
      "Zu viele Anfragen. Bitte in etwa 24 Stunden nochmal versuchen.",
    );
  });
});

describe("clearErrorMessage", () => {
  it("keeps its own sentence for a server that cannot clear", () => {
    expect(clearErrorMessage("not_configured")).toBe(
      "Das Leeren ist auf diesem Server noch nicht eingerichtet.",
    );
  });

  it("leaves the other codes to errorMessage", () => {
    expect(clearErrorMessage("rate_limited", 7200)).toBe(
      errorMessage("rate_limited", 7200),
    );
  });
});

describe("videoErrorMessage", () => {
  it.each([
    [
      "not_configured",
      "Das Promovideo ist auf diesem Server nicht eingerichtet.",
    ],
    ["content_rejected", "Der Videodienst hat den Render abgelehnt."],
    ["storage", "Der Browser kann das Video nicht speichern."],
  ] as const)("says its own text of %s", (code, text) => {
    expect(videoErrorMessage(code)).toBe(text);
  });

  it("leaves the other codes to errorMessage", () => {
    expect(videoErrorMessage("model_timeout")).toBe(
      errorMessage("model_timeout"),
    );
    expect(videoErrorMessage("rate_limited", 600)).toBe(
      "Zu viele Anfragen. Bitte in 10 Minuten nochmal versuchen.",
    );
  });
});

describe("checkErrorMessage", () => {
  it.each([
    ["rate_limited", "Zu viele Prüfungen. Bitte später nochmal versuchen."],
    ["not_configured", "Die Prüfung ist auf diesem Server nicht eingerichtet."],
    ["storage", "Der Browser kann das Bild des Renders nicht lesen."],
    ["read", "Der Browser kann die Skizze nicht zeichnen."],
  ] as const)("says its own text of %s", (code, text) => {
    expect(checkErrorMessage(code, 600)).toBe(text);
  });

  it("leaves the other codes to errorMessage", () => {
    expect(checkErrorMessage("model_timeout")).toBe(
      errorMessage("model_timeout"),
    );
    expect(checkErrorMessage("model_failed")).toBe(
      errorMessage("model_failed"),
    );
    expect(checkErrorMessage("network")).toBe(errorMessage("network"));
  });
});
