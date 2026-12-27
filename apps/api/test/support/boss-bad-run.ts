import type { ArrangedPiece, Arrangement, Collection } from "@vm-planner/wall";
import { collectionById } from "@vm-planner/wall";
import { colourNames } from "../../src/wall/render-prompt.ts";

/**
 * The arrangement of the BOSS render of 2 Dec 2026 that ignored the trouser standard: two new
 * mannequins, two rails, the table and the shelf, 17 occupied places. The order of the pieces and
 * the refs is read from the prompt that was sent.
 */
const piece = (
  product: string,
  display: ArrangedPiece["display"],
  quantity = 1,
  position?: ArrangedPiece["position"],
): ArrangedPiece => ({
  product,
  display,
  quantity,
  ...(position === undefined ? {} : { position }),
});

export const BOSS_BAD_RUN: Arrangement = [
  {
    type: "mannequin",
    origin: "added",
    pieces: [
      piece("Anzugsakko Huge", "worn", 1, "top"),
      piece("Anzughose Huge", "worn", 1, "bottom"),
    ],
  },
  {
    type: "rail",
    origin: "detected",
    pieces: [
      piece("Anzugsakko Huge", "hanging_front"),
      piece("Anzughose Huge", "hanging_side"),
      piece("Veloursjacke Malbano", "hanging_side"),
      piece("Hemd Hank", "hanging_front"),
    ],
  },
  {
    type: "table",
    origin: "detected",
    pieces: [
      piece("Hemd Hank", "folded_stack", 3),
      piece("Polo Pallas", "folded_stack", 3),
      piece("Polo-Pullover Lancione", "folded_stack", 3),
    ],
  },
  {
    type: "shelf",
    origin: "detected",
    pieces: [
      piece("Jeans Delaware", "folded_stack", 3),
      piece("Hose Kaiton", "folded_stack", 3),
      piece("Polo-Pullover Lancione", "folded_stack", 3),
      piece("Polo-Pullover Lancione", "folded_stack", 3),
    ],
  },
  {
    type: "rail",
    origin: "detected",
    pieces: [
      piece("Anzugsakko Huge", "hanging_front"),
      piece("Anzughose Huge", "hanging_side"),
    ],
  },
  {
    type: "mannequin",
    origin: "added",
    pieces: [
      piece("Veloursjacke Malbano", "worn", 1, "top"),
      piece("Jeans Delaware", "worn", 1, "bottom"),
    ],
  },
];

/** The refs in the order the page sent them. */
export const BOSS_BAD_RUN_REFS: readonly string[] = [
  "Anzugsakko Huge",
  "Anzughose Huge",
  "Polo-Pullover Lancione",
  "Veloursjacke Malbano",
  "Hemd Hank",
  "Jeans Delaware",
  "Polo Pallas",
  "Hose Kaiton",
];

export const BOSS_BAD_RUN_LIGHT = { kelvin: 3500, intensity: 80 };

export const BOSS: Collection = collectionById("boss");

export const BOSS_BAD_RUN_COLOURS: ReadonlyMap<string, string> = colourNames(
  BOSS.products,
);
