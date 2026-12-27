import {
  ZONES,
  ZONE_NAMES,
  type StoreFormat,
  type Zone,
} from "@vm-planner/core";

/** The zones that have at least one fixture in `format`, in `ZONES` order. */
export function presetZones(format: StoreFormat): Zone[] {
  const withFixtures = new Set(format.fixtures.map((fixture) => fixture.zone));
  return ZONES.filter((zone) => withFixtures.has(zone));
}

/** "Window", "Left wall", "Centre": the display name with a capital first letter. */
export function zoneTitle(zone: Zone): string {
  const name = ZONE_NAMES[zone];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}
