import {
  fitPlacement,
  mergeStacks,
  placeProduct,
  slotTakes,
  type Fixture,
  type Placement,
  type SlotRef,
} from "@vm-planner/wall";
import type { Selection } from "../store-types.ts";
import { clickTarget } from "./dressing.ts";
import type { Held } from "./held.ts";

/** What a slot shows of the product the collection points at. */
export type Landing = {
  /** This slot is where the product would land: it gets the ring. */
  readonly aimed: boolean;
  /** The placement the product would make there, drawn as a ghost; `null` when it changes nothing. */
  readonly ghost: Placement | null;
};

const NOT_AIMED: Landing = { aimed: false, ghost: null };

/**
 * Where a held product lands, by the rules that place it: a hovered or focused product on the
 * selected slot (what a click does), a dragged one on the slot it is over (what a drop does).
 * The ghost is what `placeProduct` would leave in the slot, so an empty slot shows the type's
 * first display and an occupied one keeps its display with the new product. A garment carried
 * from another slot lands as `moveGarment` leaves it (`fitPlacement`), and over its own slot
 * it changes nothing; a slot that does not take the piece (`slotTakes`) shows nothing. A stack
 * carried onto a stack of the same product lands as the merged stack (`mergeStacks`: the ghost is
 * the target with its new count); when no piece fits the drop changes nothing, so the slot is
 * not aimed and has no ghost.
 */
export function landingOf(
  fixture: Fixture,
  slotIndex: number,
  held: Held | null,
  selected: boolean,
  over: boolean,
): Landing {
  if (held === null || !(held.by === "drag" ? over : selected)) {
    return NOT_AIMED;
  }
  if (held.by === "drag" && held.from !== undefined) {
    const own =
      held.from.fixtureId === fixture.id && held.from.slotIndex === slotIndex;
    if (
      own ||
      !slotTakes(fixture.type, slotIndex, held.from.placement.productId)
    ) {
      return NOT_AIMED;
    }
    const current = fixture.slots[slotIndex] ?? null;
    const merge =
      current === null ? null : mergeStacks(held.from.placement, current);
    if (merge !== null) {
      return merge.kind === "full"
        ? NOT_AIMED
        : { aimed: true, ghost: merge.target };
    }
    return {
      aimed: true,
      ghost: fitPlacement(held.from.placement, fixture.type),
    };
  }
  if (!slotTakes(fixture.type, slotIndex, held.productId)) {
    return NOT_AIMED;
  }
  const current = fixture.slots[slotIndex] ?? null;
  const placed =
    placeProduct(fixture, slotIndex, held.productId).slots[slotIndex] ?? null;
  const changes = placed !== current;
  return {
    aimed: changes || held.by === "drag",
    ghost: changes ? placed : null,
  };
}

/**
 * The slot a hovered or focused product lands on when it is clicked (`clickTarget`, the rule the
 * collection block's click follows). A dragged
 * product lands where it is dropped, so it has no aim; nor has a product that is not held.
 */
export function aimOf(
  fixtures: readonly Fixture[],
  selection: Selection | null,
  held: Held | null,
): SlotRef | null {
  if (held === null || held.by === "drag") {
    return null;
  }
  return clickTarget(fixtures, selection, held.productId);
}
