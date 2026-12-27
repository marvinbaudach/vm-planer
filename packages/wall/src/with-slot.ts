import type { Fixture, Placement } from "./schemas.ts";

/** The fixture with one slot replaced (or emptied by `null`); the input is left alone. */
export function withSlot(
  fixture: Fixture,
  slotIndex: number,
  placement: Placement | null,
): Fixture {
  return {
    ...fixture,
    slots: fixture.slots.map((slot, index) =>
      index === slotIndex ? placement : slot,
    ),
  };
}
