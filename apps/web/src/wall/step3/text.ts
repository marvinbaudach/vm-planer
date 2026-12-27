/** The text of step 3's panel, stage and dialogs: the German table first, the English one typed by it. */

const panelDe = {
  layout: "Aufbau",
  light: "Licht",
  rendering: "Rendere …",
  renderTakes:
    "Das dauert etwa ein bis zwei Minuten. Das Foto bleibt, bis der Render fertig ist.",
  cancel: "Abbrechen",
  renderLayout: "Aufbau rendern",
  render: "Rendern",
  versions: "Versionen",
  noRender: "Noch kein Render.",
  guide: "Bestückungsanleitung",
  videoRunning: "Promovideo entsteht …",
  videoTakes: "Das dauert etwa vier Minuten.",
  createVideo: "Promovideo erstellen",
  watchVideo: "Promovideo ansehen",
};
const panelEn: typeof panelDe = {
  layout: "Layout",
  light: "Light",
  rendering: "Rendering …",
  renderTakes:
    "This takes about one to two minutes. The photo stays until the render is ready.",
  cancel: "Cancel",
  renderLayout: "Render the layout",
  render: "Render",
  versions: "Versions",
  noRender: "No render yet.",
  guide: "Stocking guide",
  videoRunning: "Creating the promo video …",
  videoTakes: "This takes about four minutes.",
  createVideo: "Create promo video",
  watchVideo: "Watch promo video",
};
export const PANEL_TEXT = { de: panelDe, en: panelEn };

const versionDe = {
  setup: "Aufbau, ohne Ware",
  /** The time of day of a version, "10:05 Uhr". */
  time: (time: string): string => `${time} Uhr`,
};
const versionEn: typeof versionDe = {
  setup: "Layout, without products",
  time: (time) => time,
};
export const VERSION_TEXT = { de: versionDe, en: versionEn };

const summaryDe = {
  /** "2 Möbel, 5 Teile". */
  arrangement: (fixtures: number, pieces: number): string =>
    `${String(fixtures)} Möbel, ${String(pieces)} ${pieces === 1 ? "Teil" : "Teile"}`,
  light: (kelvin: number, intensity: number): string =>
    `${String(kelvin)} K · ${String(intensity)} %`,
  videoFileName: (time: string): string => `promovideo${time}.mp4`,
  deviations: (count: number): string =>
    count === 1 ? "1 Abweichung" : `${String(count)} Abweichungen`,
  checked: "geprüft",
  corrected: "korrigiert",
};
const summaryEn: typeof summaryDe = {
  arrangement: (fixtures, pieces) =>
    `${String(fixtures)} ${fixtures === 1 ? "fixture" : "fixtures"}, ${String(pieces)} ${pieces === 1 ? "piece" : "pieces"}`,
  light: (kelvin, intensity) => `${String(kelvin)} K · ${String(intensity)}%`,
  videoFileName: (time) => `promo-video${time}.mp4`,
  deviations: (count) =>
    count === 1 ? "1 difference" : `${String(count)} differences`,
  checked: "checked",
  corrected: "corrected",
};
export const SUMMARY_TEXT = { de: summaryDe, en: summaryEn };

const stageDe = {
  loadingPhoto: "Das Foto wird geladen.",
  clearedPhotoAlt: "Geleertes Foto des Shops",
  sketchAlt: "Skizze des Aufbaus",
  compare: "Vergleichen",
  renderAlt: "Render des Aufbaus",
  originalAlt: "Originalfoto des Shops",
  compareLabel: "Vorher und Nachher vergleichen",
  valueText: (position: number): string => `${String(position)} % Vorher`,
  before: "Vorher",
  after: "Nachher",
  rendering: "Der Render entsteht.",
};
const stageEn: typeof stageDe = {
  loadingPhoto: "The photo is loading.",
  clearedPhotoAlt: "Cleared photo of the shop",
  sketchAlt: "Sketch of the layout",
  compare: "Compare",
  renderAlt: "Render of the layout",
  originalAlt: "Original photo of the shop",
  compareLabel: "Compare before and after",
  valueText: (position) => `${String(position)}% before`,
  before: "Before",
  after: "After",
  rendering: "The render is being made.",
};
export const STAGE_TEXT = { de: stageDe, en: stageEn };

const checkDe = {
  running: "Render wird geprüft …",
  failed: "Die Prüfung hat nicht geklappt.",
  ok: "Geprüft: Der Render entspricht dem Aufbau.",
  heading: "Abweichungen vom Aufbau",
  major: "grob",
  correct: "Mit Korrektur neu rendern",
  correctNote:
    "Die Abweichungen gehen als Hinweise an den Bilddienst. Das Ergebnis kommt als neue Version dazu.",
  check: "Render prüfen",
};
const checkEn: typeof checkDe = {
  running: "Checking the render …",
  failed: "The check did not work.",
  ok: "Checked: the render matches the layout.",
  heading: "Differences from the layout",
  major: "major",
  correct: "Render again with corrections",
  correctNote:
    "The differences go to the image service as notes. The result is added as a new version.",
  check: "Check render",
};
export const CHECK_TEXT = { de: checkDe, en: checkEn };

const videoDe = {
  heading: "Promovideo",
  missing: "Das Video lässt sich nicht laden.",
  loading: "Das Video wird geladen …",
  note: "KI-Impression aus dem Render. Verbindlich sind Skizze und Bestückungsanleitung.",
  download: "Herunterladen",
  close: "Schliessen",
  speed: "Tempo",
  /** The label of a playback rate: 1, 0.5 or 0.25. */
  rate: (rate: number): string => `${String(rate).replace(".", ",")}×`,
};
const videoEn: typeof videoDe = {
  heading: "Promo video",
  missing: "The video cannot be loaded.",
  loading: "The video is loading …",
  note: "AI impression from the render. The sketch and the stocking guide are what counts.",
  download: "Download",
  close: "Close",
  speed: "Speed",
  rate: (rate) => `${String(rate)}×`,
};
export const VIDEO_TEXT = { de: videoDe, en: videoEn };

const adoptDe = {
  button: "Als Grundlage übernehmen",
  question: "Als Grundlage übernehmen?",
  explanation:
    "Das Rendering wird zum Foto. Das bisherige Foto und alle Renderings werden entfernt.",
  confirm: "Übernehmen",
  cancel: "Abbrechen",
};
const adoptEn: typeof adoptDe = {
  button: "Use as base",
  question: "Use as base?",
  explanation:
    "The render becomes the photo. The previous photo and all renders are removed.",
  confirm: "Use",
  cancel: "Cancel",
};
export const ADOPT_TEXT = { de: adoptDe, en: adoptEn };

const noteDe = { label: "Hinweis fürs Rendering" };
const noteEn: typeof noteDe = { label: "Note for the render" };
export const NOTE_TEXT = { de: noteDe, en: noteEn };
