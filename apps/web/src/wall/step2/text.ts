import type { Depth } from "@vm-planner/wall";

/** The interface text of the step-2 sidebar, German first; the English table is typed by it. */

const addFixturesDe = { title: "Möbel hinzufügen" };
const addFixturesEn: typeof addFixturesDe = { title: "Add fixtures" };
export const ADD_FIXTURES_TEXT = { de: addFixturesDe, en: addFixturesEn };

const arrangeVeilDe = {
  working: "Die KI bestückt die Wand …",
  cancel: "Abbrechen",
};
const arrangeVeilEn: typeof arrangeVeilDe = {
  working: "The AI is stocking the wall …",
  cancel: "Cancel",
};
export const ARRANGE_VEIL_TEXT = { de: arrangeVeilDe, en: arrangeVeilEn };

const brandDe = { title: "Marke" };
const brandEn: typeof brandDe = { title: "Brand" };
export const BRAND_TEXT = { de: brandDe, en: brandEn };

const collectionDe = {
  title: (brand: string) => `Kollektion · ${brand}`,
  accessories: "Accessoires",
  hintWithSlot: "Antippen legt das Teil auf den gewählten Platz.",
  hintWithoutSlot:
    "Ein Teil antippen: es kommt auf den nächsten freien Platz. Oder auf einen Platz in der Skizze ziehen.",
};
const collectionEn: typeof collectionDe = {
  title: (brand) => `Collection · ${brand}`,
  accessories: "Accessories",
  hintWithSlot: "Click to put the piece on the chosen position.",
  hintWithoutSlot:
    "Click a piece: it goes to the next free position. Or drag it to a position in the sketch.",
};
export const COLLECTION_TEXT = { de: collectionDe, en: collectionEn };

const guidelineDe = {
  title: "Markenvorgabe",
  read: "Vorgabe lesen und ändern",
  textLabel: "Text der Vorgabe",
  reset: "Zurücksetzen",
  replaceQuestion: "Bestückung ersetzen?",
  replace: "Ersetzen",
  cancel: "Abbrechen",
  running: "Die KI bestückt die Wand …",
  arrange: "Nach Vorgabe bestücken",
  needFixture: "Erst ein Möbel mit Plätzen hinzufügen.",
};
const guidelineEn: typeof guidelineDe = {
  title: "Brand guideline",
  read: "Read and change the guideline",
  textLabel: "Guideline text",
  reset: "Reset",
  replaceQuestion: "Replace the stocking?",
  replace: "Replace",
  cancel: "Cancel",
  running: "The AI is stocking the wall …",
  arrange: "Stock by guideline",
  needFixture: "Add a fixture with positions first.",
};
export const GUIDELINE_TEXT = { de: guidelineDe, en: guidelineEn };

const lightDe = {
  title: "Licht",
  colour: "Lichtfarbe",
  intensity: "Lichtintensität",
};
const lightEn: typeof lightDe = {
  title: "Light",
  colour: "Light colour",
  intensity: "Light intensity",
};
export const LIGHT_TEXT = { de: lightDe, en: lightEn };

const overviewDe = { title: "Übersicht", empty: "Noch nichts platziert." };
const overviewEn: typeof overviewDe = {
  title: "Overview",
  empty: "Nothing placed yet.",
};
export const OVERVIEW_TEXT = { de: overviewDe, en: overviewEn };

const notesDe = { title: "Hinweise der KI" };
const notesEn: typeof notesDe = { title: "Notes from the AI" };
export const NOTES_TEXT = { de: notesDe, en: notesEn };

const signDe = {
  title: "Schriftzug",
  show: "Schriftzug der Marke zeigen",
  size: "Grösse",
  note: "Die KI malt ihn nicht: Er wird nach dem Rendern exakt eingesetzt.",
  label: (brand: string) => `Schriftzug «${brand}»`,
  hint: "Ziehen oder Pfeiltasten: verschieben. Plus und Minus: Grösse. Entf: ausblenden.",
};
const signEn: typeof signDe = {
  title: "Wordmark",
  show: "Show the brand's wordmark",
  size: "Size",
  note: "The AI does not paint it: it is set in exactly after rendering.",
  label: (brand) => `Wordmark “${brand}”`,
  hint: "Drag or arrow keys: move. Plus and minus: size. Delete: hide.",
};
export const SIGN_TEXT = { de: signDe, en: signEn };

const panelDe = { resetLayout: "Aufbau zurücksetzen" };
const panelEn: typeof panelDe = { resetLayout: "Reset the layout" };
export const PANEL_TEXT = { de: panelDe, en: panelEn };

const stageDe = { photoAlt: "Geleertes Foto des Shops" };
const stageEn: typeof stageDe = { photoAlt: "Cleared photo of the shop" };
export const STAGE_TEXT = { de: stageDe, en: stageEn };

const finishDe = { none: "Ohne Angabe", colour: "Farbe" };
const finishEn: typeof finishDe = { none: "Not specified", colour: "Colour" };
export const FINISH_TEXT = { de: finishDe, en: finishEn };

/** The two depths, in the order the buttons stand. */
export const DEPTH_ORDER: readonly Depth[] = ["wall", "front"];

const depthDe: Record<Depth, string> = {
  wall: "An der Wand",
  front: "Davor im Raum",
};
const depthEn: Record<Depth, string> = {
  wall: "On the wall",
  front: "In front",
};
export const DEPTH_TEXT = { de: depthDe, en: depthEn };
