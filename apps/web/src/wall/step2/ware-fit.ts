import type { Display } from "@vm-planner/wall";

/** How a product photo sits in a box: letterboxed or cropped, and where (as fractions). */
export type WareFit = {
  readonly fit: "contain" | "cover";
  /** Where the photo's overflow is cut, or its slack goes: 0 left or top, 1 right or bottom. */
  readonly x: number;
  readonly y: number;
};

/**
 * How the photo sits in the marks of a display: a hanging garment seen from the front whole;
 * from the side only the strip down its middle; folded and flat pieces a crop of its middle.
 * The step-2 slot and the sketch export read the same table.
 */
export const WARE_FIT: Readonly<Record<Display, WareFit>> = {
  hanging_front: { fit: "contain", x: 0.5, y: 0.5 },
  hanging_side: { fit: "cover", x: 0.5, y: 0.35 },
  folded_single: { fit: "cover", x: 0.5, y: 0.45 },
  folded_stack: { fit: "cover", x: 0.5, y: 0.45 },
  flat: { fit: "cover", x: 0.5, y: 0.45 },
  worn: { fit: "cover", x: 0.5, y: 0.3 },
  standing: { fit: "contain", x: 0.5, y: 1 },
};

/**
 * How wide a slot of a table or shelf is in the sketch, in cm: an accessory (`ACCESSORY_BOX`) is as
 * wide as its cm are of this, so a bag of 34 cm fills most of its slot and a belt of 12 cm a third.
 */
export const ACCESSORY_SLOT_CM = 40;

/** The product photos stand on this grey; a whole garment in a mark is letterboxed with it. */
export const PHOTO_GROUND = "#d6d5da";

/** A piece on a mannequin's head stands on the lower edge of the head's box, whole. */
export const HEAD_FIT: WareFit = { fit: "contain", x: 0.5, y: 1 };
