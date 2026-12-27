import type { Fixture, Slot, StoreFormat } from "@vm-planner/core";
import type { DerivedView } from "../state/derive.ts";
import { degToRad, vec3ToMeters, type Transform } from "./units.ts";

/**
 * Hanging garments are seen side-on: their flat face is turned a quarter turn
 * from the fixture's front, so slots 25 cm apart do not overlap. One constant
 * for every fixture, so all garments on one fixture face the same way.
 */
export const HANGING_YAW_DEG = 90;

export function fixtureOfSlot(
  format: StoreFormat,
  slot: Slot,
): Fixture | undefined {
  return format.fixtures.find((fixture) => fixture.id === slot.fixtureId);
}

/**
 * Where an item placed in `slot` stands. Hanging garments hang from the slot
 * point; folded stacks stand on it; a mannequin stands on the floor at it.
 */
export function placementTransform(slot: Slot, fixture: Fixture): Transform {
  const yaw =
    slot.kind === "hanging"
      ? fixture.rotationY + HANGING_YAW_DEG
      : fixture.rotationY;
  return { position: vec3ToMeters(slot.position), rotationY: degToRad(yaw) };
}

/** Ids of the mannequin fixtures that wear a look; the fixture layer must not draw them again. */
export function dressedFixtureIds(view: DerivedView): ReadonlySet<string> {
  return new Set([...view.byLook.values()].map(({ slot }) => slot.fixtureId));
}
