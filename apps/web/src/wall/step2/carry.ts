import type { SlotRef } from "@vm-planner/wall";
import type { Held } from "./held.ts";

/** The fade of every fixture that is not in focus: its places, tag and (while reached) picture; keyboard focus inside it lifts the fade. A literal, so that Tailwind finds it. */
export const FADED = "opacity-45 has-[:focus-visible]:opacity-100";

/** A tag at rest is quieter, but keyboard focus keeps it fully visible. */
export const RESTING = "opacity-70 has-[:focus-visible]:opacity-100";

/** A piece is carried for as long as a native drag of it runs: a product from the collection or a garment from a slot. */
export function carrying(
  held: Held | null,
): held is Extract<Held, { readonly by: "drag" }> {
  return held?.by === "drag";
}

/**
 * The fixture whose slot a carried piece entered last (`now`), after it has entered `entered`.
 * Nothing is reached while nothing is carried, and the slot a garment was lifted from does not
 * reach its fixture as long as nothing is reached.
 */
export function reachOf(
  now: string | null,
  held: Held | null,
  entered: SlotRef,
): string | null {
  if (!carrying(held)) {
    return null;
  }
  const own =
    held.from !== undefined &&
    held.from.fixtureId === entered.fixtureId &&
    held.from.slotIndex === entered.slotIndex;
  return now === null && own ? now : entered.fixtureId;
}

type Focus = {
  readonly held: Held | null;
  readonly reached: string | null;
  readonly moving: string | null;
  readonly pointed: string | null;
  readonly selected: string | null;
};

/**
 * The fixture whose places and tag show in full; the others fade. While a piece is carried it is
 * the one reached, and none before one is. At rest it is the fixture being moved or resized, else
 * the one the pointer is on, else the selected one.
 */
export function focusOf({
  held,
  reached,
  moving,
  pointed,
  selected,
}: Focus): string | null {
  return carrying(held) ? reached : (moving ?? pointed ?? selected);
}
