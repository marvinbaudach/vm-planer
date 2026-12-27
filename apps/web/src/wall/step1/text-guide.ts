import type { GuideStepId } from "./guide.ts";

/** The sub-steps and sentences of step 1's guide (`guide.ts`). */
const guideDe = {
  labels: {
    photo: "Foto",
    frame: "Bereich",
    choice: "Auswahl",
    clear: "Leeren",
  } satisfies Record<GuideStepId, string>,
  preparing: "Das Foto wird vorbereitet …",
  choosePhoto: "Foto des Shops wählen: Wand frontal und ganz im Bild.",
  drawFrame:
    "Auf dem Foto einen Rahmen um den Bereich ziehen, der befüllt wird.",
  detecting: "Die KI erkennt, was im Rahmen steht …",
  detectionFailed:
    "Die Erkennung hat nicht geklappt. Erneut versuchen oder ohne Auswahl leeren.",
  chooseEach: "Pro Möbel wählen: Behalten oder Entfernen. Dann unten leeren.",
  clearing: "Die KI leert den Bereich. Das dauert etwa eine Minute.",
  clearingFailed: "Das Leeren hat nicht geklappt. Erneut versuchen.",
  notDetected: (removeUnlisted: boolean): string =>
    `Noch nicht erkannt. «Erneut erkennen» oder gleich unten leeren: ${removeUnlisted ? "dann wird alles im Rahmen entfernt." : "dann wird nur die Ware entfernt."}`,
  nothingDetected: (removeUnlisted: boolean): string =>
    `Nichts erkannt: ${removeUnlisted ? "alles im Rahmen wird entfernt." : "nur die Ware wird entfernt."} Unten leeren.`,
  acceptedEmpty: "Bereich als leer übernommen. Weiter mit «Weiter: Aufbau».",
  cleared: "Geleert. Original und Geleert vergleichen, dann «Weiter: Aufbau».",
};
const guideEn: typeof guideDe = {
  labels: {
    photo: "Photo",
    frame: "Area",
    choice: "Choice",
    clear: "Clear",
  },
  preparing: "Preparing the photo …",
  choosePhoto:
    "Choose a photo of the shop: wall straight on and fully in view.",
  drawFrame: "Draw a frame on the photo around the area to be stocked.",
  detecting: "The AI is detecting what stands in the frame …",
  detectionFailed:
    "Detection did not work. Try again or clear without a choice.",
  chooseEach: "Choose per fixture: Keep or Remove. Then clear below.",
  clearing: "The AI is clearing the area. This takes about a minute.",
  clearingFailed: "Clearing did not work. Try again.",
  notDetected: (removeUnlisted) =>
    `Not detected yet. “Detect again” or clear straight away below: ${removeUnlisted ? "then everything in the frame is removed." : "then only the products are removed."}`,
  nothingDetected: (removeUnlisted) =>
    `Nothing detected: ${removeUnlisted ? "everything in the frame will be removed." : "only the products will be removed."} Clear below.`,
  acceptedEmpty: "Area accepted as empty. Continue with “Next: Layout”.",
  cleared: "Cleared. Compare Original and Cleared, then “Next: Layout”.",
};
export const GUIDE_TEXT = { de: guideDe, en: guideEn };

/** The summary line over the buttons (`choice.ts`). */
const choiceDe = {
  stays: (kept: number): string =>
    kept === 1 ? "1 Möbel bleibt" : `${String(kept)} Möbel bleiben`,
  everythingInFrame: "Alles im Rahmen wird entfernt.",
  everythingGone: (removed: number): string =>
    `Ware, ${removed === 1 ? "das Möbel" : `alle ${String(removed)} Möbel`} und alles Übrige im Rahmen werden entfernt.`,
  staysAndEverything: (stays: string): string =>
    `${stays}, Ware und alles Übrige im Rahmen werden entfernt.`,
  staysRemovedAndEverything: (stays: string, removed: number): string =>
    `${stays}, ${String(removed)} ${removed === 1 ? "wird" : "werden"} entfernt, dazu Ware und alles Übrige im Rahmen.`,
  onlyProducts: "Nur die Ware wird entfernt, Möbel und Deko bleiben.",
  onlyProductsAllStay: (kept: number): string =>
    `Nur die Ware wird entfernt, ${kept === 1 ? "das Möbel bleibt" : `alle ${String(kept)} Möbel bleiben`}.`,
  productsAndFixtures: (kept: number, removed: number): string =>
    `Ware und ${removed === 1 ? "1 Möbel werden" : `${kept === 0 ? "alle " : ""}${String(removed)} Möbel werden`} entfernt`,
};
const choiceEn: typeof choiceDe = {
  stays: (kept) =>
    kept === 1 ? "1 fixture stays" : `${String(kept)} fixtures stay`,
  everythingInFrame: "Everything in the frame will be removed.",
  everythingGone: (removed) =>
    `Products, ${removed === 1 ? "the fixture" : `all ${String(removed)} fixtures`} and everything else in the frame will be removed.`,
  staysAndEverything: (stays) =>
    `${stays}, products and everything else in the frame will be removed.`,
  staysRemovedAndEverything: (stays, removed) =>
    `${stays}, ${String(removed)} will be removed, plus products and everything else in the frame.`,
  onlyProducts:
    "Only the products will be removed; fixtures and decoration stay.",
  onlyProductsAllStay: (kept) =>
    `Only the products will be removed, ${kept === 1 ? "the fixture stays" : `all ${String(kept)} fixtures stay`}.`,
  productsAndFixtures: (kept, removed) =>
    `Products and ${removed === 1 ? "1 fixture" : `${kept === 0 ? "all " : ""}${String(removed)} fixtures`} will be removed`,
};
export const CHOICE_TEXT = { de: choiceDe, en: choiceEn };

/** The thirds of the frame a detected fixture stands in (`detected-labels.ts`). */
const placeDe = { left: "links", middle: "Mitte", right: "rechts" };
const placeEn: typeof placeDe = {
  left: "left",
  middle: "middle",
  right: "right",
};
export const PLACE_TEXT = { de: placeDe, en: placeEn };
