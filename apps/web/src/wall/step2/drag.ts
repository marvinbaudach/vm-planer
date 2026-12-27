import type { SlotRef } from "@vm-planner/wall";
import { z } from "zod";

/** The drag-and-drop type that carries a product's id from the collection to a slot. */
export const PRODUCT_DRAG_TYPE = "application/x-wall-product";
/** The type that carries a slot of the sketch (`SlotRef` as JSON) to another slot. */
export const SLOT_DRAG_TYPE = "application/x-wall-slot";

const SLOT_REF = z.object({ fixtureId: z.string(), slotIndex: z.number() });

/** The slot a drag carries, or `null` for anything that is not one. */
export function parseSlotDrag(raw: string): SlotRef | null {
  try {
    const parsed = SLOT_REF.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    // Not JSON: not ours.
    return null;
  }
}
