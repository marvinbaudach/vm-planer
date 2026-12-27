import type { ArrangedPiece, Arrangement } from "@vm-planner/wall";

/**
 * The arrangement of the paid BOSS render of 3 Dec 2026 (both rails full, three pieces to a
 * section) whose prompt went out in the `tight-short` form: the suit trousers hang side-on on both
 * rails, and the checker found them at full length. Pieces and refs as that request sent them.
 */
const piece = (
  product: string,
  display: ArrangedPiece["display"],
  quantity = 3,
  position?: ArrangedPiece["position"],
): ArrangedPiece => ({
  product,
  display,
  quantity,
  ...(position === undefined ? {} : { position }),
});

const rail = (): Arrangement[number] => ({
  type: "rail",
  origin: "detected",
  pieces: [
    piece("Anzugsakko Huge", "hanging_front"),
    piece("Anzughose Huge", "hanging_side"),
    piece("Veloursjacke Malbano", "hanging_side"),
    piece("Veloursjacke Malbano", "hanging_side"),
  ],
});

export const BOSS_FULL_RAILS_RUN: Arrangement = [
  {
    type: "mannequin",
    origin: "added",
    pieces: [
      piece("Anzugsakko Huge", "worn", 1, "top"),
      piece("Anzughose Huge", "worn", 1, "bottom"),
    ],
  },
  rail(),
  {
    type: "table",
    origin: "detected",
    pieces: [
      piece("Hemd Hank", "folded_stack"),
      piece("Polo Pallas", "folded_stack"),
      piece("Polo-Pullover Lancione", "folded_stack"),
    ],
  },
  {
    type: "shelf",
    origin: "detected",
    pieces: [
      piece("Jeans Delaware", "folded_stack"),
      piece("Hose Kaiton", "folded_stack"),
      piece("Gürtel Carmello", "standing", 1),
    ],
  },
  rail(),
  {
    type: "mannequin",
    origin: "added",
    pieces: [
      piece("Veloursjacke Malbano", "worn", 1, "top"),
      piece("Jeans Delaware", "worn", 1, "bottom"),
    ],
  },
];

export const BOSS_FULL_RAILS_REFS: readonly string[] = [
  "Gürtel Carmello",
  "Veloursjacke Malbano",
  "Anzugsakko Huge",
  "Anzughose Huge",
  "Jeans Delaware",
  "Hemd Hank",
  "Polo Pallas",
  "Polo-Pullover Lancione",
];
