import type { Placement, SlotRef } from "@vm-planner/wall";

/** The slot that has just refused a piece, and the number of that refusal. */
export type Refusal = { readonly at: SlotRef; readonly flash: number };

/** A garment lifted from its slot: where it came from and what it is there. */
export type Carried = SlotRef & { readonly placement: Placement };

/**
 * A product the pointer or the keyboard is on, or that is being dragged: the sketch shows where
 * it would land. It lives in the page, not in the store.
 */
export type Held = {
  readonly productId: string;
} & (
  | {
      /** Hovered or focused: it lands on the selected slot. */
      readonly by: "hover";
    }
  | {
      /** Dragged: it lands on the slot it is held over. */
      readonly by: "drag";
      /** Set when the drag began on a slot of the sketch: the garment moves instead of being copied. */
      readonly from?: Carried;
    }
);
