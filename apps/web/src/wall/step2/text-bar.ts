/** The interface text of the selection bar, the draft, the sketch and the dressing hints, German first. */

const barDe = {
  draftingHint:
    "Neues Möbel: in die Skizze klicken, wo es stehen soll. Esc bricht ab.",
  idleHint:
    "In der Skizze ein Möbel oder einen Platz antippen. Ein Möbel lässt sich an seinem Namen ziehen und an den Griffen in Breite und Höhe ändern.",
  noFixtures: "Noch kein Möbel. Rechts unter «Möbel hinzufügen» eines wählen.",
  move: "Position",
  moveLeft: "Nach links schieben",
  moveRight: "Nach rechts schieben",
  moveUp: "Nach oben schieben",
  moveDown: "Nach unten schieben",
  width: "Breite",
  narrower: "Schmaler",
  wider: "Breiter",
  height: "Höhe",
  taller: "Höher",
  shorter: "Niedriger",
  depth: "Tiefe",
  remove: "Löschen",
  undo: "Rückgängig",
  redo: "Wiederholen",
  why: "Warum hier",
};
const barEn: typeof barDe = {
  draftingHint:
    "New fixture: click in the sketch where it should stand. Esc cancels.",
  idleHint:
    "Click a fixture or a position in the sketch. A fixture can be dragged by its name and resized in width and height by its handles.",
  noFixtures: "No fixture yet. Choose one on the right under “Add fixtures”.",
  move: "Move",
  moveLeft: "Move left",
  moveRight: "Move right",
  moveUp: "Move up",
  moveDown: "Move down",
  width: "Width",
  narrower: "Narrower",
  wider: "Wider",
  height: "Height",
  taller: "Taller",
  shorter: "Shorter",
  depth: "Depth",
  remove: "Delete",
  undo: "Undo",
  redo: "Redo",
  why: "Why here",
};
export const BAR_TEXT = { de: barDe, en: barEn };

const slotRowDe = {
  empty: "Leer. Rechts ein Produkt aus der Kollektion wählen.",
  clear: "Platz leeren",
  fewer: "Ein Teil weniger",
  more: "Ein Teil mehr",
  pieces: (count: number) => `${String(count)} Teile`,
  removeLabel: (product: string, fixture: string, slot: string) =>
    `${product} von ${fixture}, ${slot} entfernen`,
};
const slotRowEn: typeof slotRowDe = {
  empty: "Empty. Choose a product from the collection on the right.",
  clear: "Clear position",
  fewer: "One piece fewer",
  more: "One piece more",
  pieces: (count) => (count === 1 ? "1 piece" : `${String(count)} pieces`),
  removeLabel: (product, fixture, slot) =>
    `Remove ${product} from ${fixture}, ${slot}`,
};
export const SLOT_ROW_TEXT = { de: slotRowDe, en: slotRowEn };

const draftDe = {
  group: "Neues Möbel",
  columns: "Plätze nebeneinander",
  height: "Höhe",
  depth: "Tiefe",
  place: "Hier absetzen",
  cancel: "Abbrechen",
  line: "In die Skizze klicken, wo das Möbel stehen soll.",
  taken:
    "An dieser Stelle steht schon ein Möbel. Eine andere Stelle wählen oder den Standort wechseln.",
  tagTaken: "Stelle belegt",
  tagNew: (type: string) => `Neu: ${type}`,
};
const draftEn: typeof draftDe = {
  group: "New fixture",
  columns: "Positions side by side",
  height: "Height",
  depth: "Depth",
  place: "Place here",
  cancel: "Cancel",
  line: "Click in the sketch where the fixture should stand.",
  taken:
    "A fixture already stands here. Choose another spot or change where it stands.",
  tagTaken: "Spot taken",
  tagNew: (type) => `New: ${type}`,
};
export const DRAFT_TEXT = { de: draftDe, en: draftEn };

const tagDe = { drag: "Ziehen, um das Möbel zu verschieben" };
const tagEn: typeof tagDe = { drag: "Drag to move the fixture" };
export const TAG_TEXT = { de: tagDe, en: tagEn };

const dressingDe = {
  oneUndressed: "1 Schaufensterpuppe ist noch unbekleidet.",
  manyUndressed: (count: number) =>
    `${String(count)} Schaufensterpuppen sind noch unbekleidet.`,
  hint: "Puppe anziehen: Teil aus der Kollektion auf Oberteil oder Unterteil ziehen – oder antippen.",
};
const dressingEn: typeof dressingDe = {
  oneUndressed: "1 mannequin is still undressed.",
  manyUndressed: (count) => `${String(count)} mannequins are still undressed.`,
  hint: "Dress the mannequin: drag a piece from the collection onto the top or the bottom, or click it.",
};
export const DRESSING_TEXT = { de: dressingDe, en: dressingEn };
