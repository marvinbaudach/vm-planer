import { ZONE_NAMES } from "../zones.ts";
import type { Zone } from "../vocab.ts";

/** Reason and warning wording (British English), quoting the rule's source text. */

export const zonePlacementReason = (zone: Zone, source: string): string =>
  `In the ${ZONE_NAMES[zone]} because of "${source}".`;

export const fallbackReason = (
  zone: Zone,
  fallback: Zone,
  source: string,
): string =>
  `No ${ZONE_NAMES[zone]} in this format, so placed at the ${ZONE_NAMES[fallback]} ("${source}").`;

export const heroReason = (source: string): string =>
  `At eye level as a hero piece ("${source}").`;

export const gradientReason = (
  direction: "lightToDark" | "darkToLight",
  noun: string,
  source: string,
): string =>
  `Sorted ${direction === "lightToDark" ? "light to dark" : "dark to light"} on this ${noun} ("${source}").`;

export const groupingReason = (
  order: readonly string[],
  source: string,
): string => `Grouped by category: ${order.join(", ")} ("${source}").`;

export const lookReason = (name: string, zone: Zone, source: string): string =>
  `Look "${name}" on the ${ZONE_NAMES[zone]} mannequin ("${source}").`;

export const defaultProductReason = (zone: Zone): string =>
  `No rule placed this piece; it fills a free slot on the ${ZONE_NAMES[zone]}.`;

export const defaultLookReason = (zone: Zone): string =>
  `No rule chose this look; it dresses a free mannequin in the ${ZONE_NAMES[zone]}.`;

export const fallbackWarning = (
  zone: Zone,
  fallback: Zone,
  source: string,
): string =>
  `No ${ZONE_NAMES[zone]} in this format; ‘${source}’ was applied to the ${ZONE_NAMES[fallback]} instead.`;

export const conflictWarning = (later: string, earlier: string): string =>
  `‘${later}’ conflicts with ‘${earlier}’; the earlier sentence wins.`;
