import { ZONES, type StoreFormat } from "@vm-planner/core";

/**
 * The fixture ids in walkthrough order: zone order (as the camera presets),
 * then fixture id. Previous and Next step through this list.
 */
export function walkthroughOrder(format: StoreFormat): readonly string[] {
  return [...format.fixtures]
    .sort(
      (a, b) =>
        ZONES.indexOf(a.zone) - ZONES.indexOf(b.zone) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .map((fixture) => fixture.id);
}

/**
 * The fixture `step` places after `fixtureId` in the walkthrough, wrapping
 * around at both ends. An id that is not in the format starts at the first
 * fixture going forward and at the last going back. Null if there are no
 * fixtures at all.
 */
export function stepFixture(
  format: StoreFormat,
  fixtureId: string,
  step: 1 | -1,
): string | null {
  const order = walkthroughOrder(format);
  if (order.length === 0) return null;
  const index = order.indexOf(fixtureId);
  const next = index < 0 ? (step === 1 ? 0 : order.length - 1) : index + step;
  return order[(next + order.length) % order.length] ?? null;
}
