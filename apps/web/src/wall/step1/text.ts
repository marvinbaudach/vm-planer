/** The text of step 1's components: the German table first, the English one typed by it. */

const clearControlsDe = {
  acceptedEmpty: "Als schon leer übernommen.",
  resetToChange: "Zurücksetzen, um die Auswahl zu ändern.",
  original: "Original",
  cleared: "Geleert",
  reset: "Leeren zurücksetzen",
  clearing: "Leere Bereich …",
  clear: "Bereich von KI leeren",
  takesAMinute: "Das dauert etwa eine Minute.",
  cancel: "Abbrechen",
  alreadyEmpty: "Bereich ist schon leer",
};
const clearControlsEn: typeof clearControlsDe = {
  acceptedEmpty: "Accepted as already empty.",
  resetToChange: "Reset to change the choice.",
  original: "Original",
  cleared: "Cleared",
  reset: "Reset clearing",
  clearing: "Clearing area …",
  clear: "Clear area with AI",
  takesAMinute: "This takes about a minute.",
  cancel: "Cancel",
  alreadyEmpty: "Area is already empty",
};
export const CLEAR_CONTROLS_TEXT = { de: clearControlsDe, en: clearControlsEn };

const clearNotesDe = {
  undoEmpty:
    "«Leeren zurücksetzen» nimmt das zurück. Bereich und Auswahl bleiben.",
  undoCleared:
    "«Leeren zurücksetzen» verwirft nur das geleerte Foto. Bereich und Auswahl bleiben: die Auswahl lässt sich ändern und neu leeren, das ist ein neuer KI-Lauf.",
  beforeClearing:
    "«Bereich von KI leeren» malt neu, «Bereich ist schon leer» lässt das Foto unverändert, ohne KI.",
};
const clearNotesEn: typeof clearNotesDe = {
  undoEmpty: "“Reset clearing” undoes this. The area and the choice stay.",
  undoCleared:
    "“Reset clearing” only discards the cleared photo. The area and the choice stay: you can change the choice and clear again, which is a new AI run.",
  beforeClearing:
    "“Clear area with AI” repaints it, “Area is already empty” leaves the photo unchanged, without AI.",
};
export const CLEAR_NOTES_TEXT = { de: clearNotesDe, en: clearNotesEn };

const detectedListDe = {
  detecting: "Erkenne Möbel …",
  keepAll: "Alle behalten",
  removeAll: "Alle entfernen",
  nothingDetected: "Nichts erkannt, Möbel von Hand hinzufügen.",
  noneDetected: "Keine erkannten Möbel.",
  detectAgain: "Erneut erkennen",
  headingOpen: "Was soll stehen bleiben?",
  headingCleared: "So wurde geleert",
  keepHint: "Behalten: bleibt im Foto, in Schritt 2 vorhanden.",
};
const detectedListEn: typeof detectedListDe = {
  detecting: "Detecting fixtures …",
  keepAll: "Keep all",
  removeAll: "Remove all",
  nothingDetected: "Nothing detected, add fixtures by hand.",
  noneDetected: "No detected fixtures.",
  detectAgain: "Detect again",
  headingOpen: "What should stay?",
  headingCleared: "How it was cleared",
  keepHint: "Keep: stays in the photo, existing in step 2.",
};
export const DETECTED_LIST_TEXT = { de: detectedListDe, en: detectedListEn };

const keepToggleDe = { keep: "Behalten", remove: "Entfernen" };
const keepToggleEn: typeof keepToggleDe = { keep: "Keep", remove: "Remove" };
export const KEEP_TOGGLE_TEXT = { de: keepToggleDe, en: keepToggleEn };

const markersDe = {
  stays: "bleibt",
  removed: "wird entfernt",
  clickToRemove: "Anklicken zum Entfernen.",
  clickToKeep: "Anklicken zum Behalten.",
  alsoProductsAndRest: "Auch Ware und alles Übrige im Rahmen wird entfernt.",
  alsoProducts: "Auch die Ware im Rahmen wird entfernt.",
};
const markersEn: typeof markersDe = {
  stays: "stays",
  removed: "is removed",
  clickToRemove: "Click to remove.",
  clickToKeep: "Click to keep.",
  alsoProductsAndRest:
    "Products and everything else in the frame will be removed too.",
  alsoProducts: "The products in the frame will be removed too.",
};
export const MARKERS_TEXT = { de: markersDe, en: markersEn };

const removeUnlistedDe = {
  label: "Auch alles Übrige im Rahmen entfernen",
  on: "An: Auch was nicht in der Liste steht, wird entfernt.",
  off: "Aus: Nur die Ware wird entfernt, Möbel und Deko bleiben.",
};
const removeUnlistedEn: typeof removeUnlistedDe = {
  label: "Also remove everything else in the frame",
  on: "On: anything that is not in the list will be removed too.",
  off: "Off: only the products will be removed, fixtures and decoration stay.",
};
export const REMOVE_UNLISTED_TEXT = {
  de: removeUnlistedDe,
  en: removeUnlistedEn,
};

const widthDe = {
  label: "Breite des Bereichs in Metern",
  hint: "Freiwillig. Hilft, Möbel im richtigen Massstab zu zeigen.",
};
const widthEn: typeof widthDe = {
  label: "Width of the area in metres",
  hint: "Optional. Helps to show fixtures at the right scale.",
};
export const WIDTH_TEXT = { de: widthDe, en: widthEn };

const stageDe = {
  preparing: "Bereite Foto vor …",
  noPhoto: "Noch kein Foto.",
  choosePhoto: "Foto wählen",
  dragHere: "Oder ein Foto hierher ziehen. JPG oder PNG.",
  loadExample: "Beispiel laden",
  exampleNote:
    "Ohne eigenes Foto: ein leerer Shop mit zwei Stangen, Regal und Tisch, dazu zwei Puppen.",
  goodPhoto:
    "Ein gutes Foto: Wand frontal und ganz im Bild, Boden sichtbar, scharf und gleichmässig hell.",
  retry: "Nochmal versuchen",
  chooseAnother: "Anderes Foto wählen",
};
const stageEn: typeof stageDe = {
  preparing: "Preparing the photo …",
  noPhoto: "No photo yet.",
  choosePhoto: "Choose photo",
  dragHere: "Or drag a photo here. JPG or PNG.",
  loadExample: "Load example",
  exampleNote:
    "Without a photo of your own: an empty shop with two rails, a shelf and a table, plus two mannequins.",
  goodPhoto:
    "A good photo: wall straight on and fully in view, floor visible, sharp and evenly lit.",
  retry: "Try again",
  chooseAnother: "Choose another photo",
};
export const STAGE_TEXT = { de: stageDe, en: stageEn };

const frameDe = {
  noFrameHint:
    "Rahmen aufziehen: auf dem Foto klicken und ziehen, um die Stelle zu markieren, die befüllt wird.",
  chosenTag: "Gewählter Bereich",
  shapeHint:
    "Punkt aus einer Kante herausziehen formt den Rahmen, Doppelklick entfernt ihn. Tastatur: Pfeiltasten, Entf.",
  corner: {
    nw: "oben links",
    ne: "oben rechts",
    sw: "unten links",
    se: "unten rechts",
  },
  moveCorner: (corner: string): string => `Ecke ${corner} verschieben`,
  insertPoint: (edge: number): string =>
    `Punkt auf Kante ${String(edge)} einfügen`,
  movePoint: (index: number, total: number): string =>
    `Punkt ${String(index)} von ${String(total)} verschieben`,
};
const frameEn: typeof frameDe = {
  noFrameHint:
    "Draw a frame: click and drag on the photo to mark the spot to be stocked.",
  chosenTag: "Chosen area",
  shapeHint:
    "Dragging a point out of an edge shapes the frame, a double click removes it. Keyboard: arrow keys, Delete.",
  corner: {
    nw: "top left",
    ne: "top right",
    sw: "bottom left",
    se: "bottom right",
  },
  moveCorner: (corner) => `Move the ${corner} corner`,
  insertPoint: (edge) => `Insert a point on edge ${String(edge)}`,
  movePoint: (index, total) =>
    `Move point ${String(index)} of ${String(total)}`,
};
export const FRAME_TEXT = { de: frameDe, en: frameEn };
