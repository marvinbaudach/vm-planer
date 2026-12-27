import type { Lang } from "@vm-planner/wall";

/** The page's title: the tab's, and the header's. */
export const DOCUMENT_TITLE: Readonly<Record<Lang, string>> = {
  de: "Wand-Konfigurator",
  en: "Wall configurator",
};

const headerDe = {
  language: "Sprache",
  discardQuestion: "Alles verwerfen?",
  discard: "Verwerfen",
  cancel: "Abbrechen",
  startOver: "Neu beginnen",
};
const headerEn: typeof headerDe = {
  language: "Language",
  discardQuestion: "Discard everything?",
  discard: "Discard",
  cancel: "Cancel",
  startOver: "Start over",
};
export const HEADER_TEXT = { de: headerDe, en: headerEn };

const footerDe = {
  back: "Zurück",
  next: (label: string) => `Weiter: ${label}`,
};
const footerEn: typeof footerDe = {
  back: "Back",
  next: (label) => `Next: ${label}`,
};
export const FOOTER_TEXT = { de: footerDe, en: footerEn };

const stepBarDe = { steps: "Schritte" };
const stepBarEn: typeof stepBarDe = { steps: "Steps" };
export const STEP_BAR_TEXT = { de: stepBarDe, en: stepBarEn };

const appDe = {
  /** What the footer's button says in step 2 once the arrangement has its render. */
  toRender: "Zum Render",
  renderLayout: "Aufbau rendern",
};
const appEn: typeof appDe = {
  toRender: "To the render",
  renderLayout: "Render the layout",
};
export const APP_TEXT = { de: appDe, en: appEn };

const blockedDe = {
  choosePhoto: "Erst ein Foto wählen.",
  markArea: "Erst den Bereich im Foto markieren.",
  clearArea: "Erst den Bereich leeren oder «Bereich ist schon leer» wählen.",
  addFixture: "Erst ein Möbel hinzufügen oder ein Teil auf einen Platz legen.",
};
const blockedEn: typeof blockedDe = {
  choosePhoto: "Choose a photo first.",
  markArea: "Mark the area in the photo first.",
  clearArea: "Clear the area first or choose “Area is already empty”.",
  addFixture: "Add a fixture or place a piece on a position first.",
};
export const BLOCKED_TEXT = { de: blockedDe, en: blockedEn };

const pillDe = {
  running: "Render läuft …",
  failedView: "Render fehlgeschlagen – ansehen",
  readyView: "Render fertig – ansehen",
  announceRunning: "Render läuft",
  announceFailed: "Render fehlgeschlagen",
  announceReady: "Render fertig",
};
const pillEn: typeof pillDe = {
  running: "Rendering …",
  failedView: "Render failed – view",
  readyView: "Render ready – view",
  announceRunning: "Rendering",
  announceFailed: "Render failed",
  announceReady: "Render ready",
};
export const PILL_TEXT = { de: pillDe, en: pillEn };
