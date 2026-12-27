import type { Zone } from "./vocab.ts";

/** Where a rule goes when its target zone does not exist. */
export const ZONE_FALLBACKS: Readonly<Record<Zone, readonly Zone[]>> = {
  window: ["entrance", "center"],
  entrance: ["center"],
  "wall-left": ["wall-back", "center"],
  "wall-right": ["wall-back", "center"],
  "wall-back": ["center"],
  center: [],
};

/** Display names used in reasons and warnings (British spelling). */
export const ZONE_NAMES: Readonly<Record<Zone, string>> = {
  window: "window",
  entrance: "entrance",
  "wall-left": "left wall",
  "wall-back": "back wall",
  "wall-right": "right wall",
  center: "centre",
};

/** Zone order for default fill and for ranking slots. */
export const FILL_ZONE_ORDER: readonly Zone[] = [
  "wall-back",
  "wall-left",
  "wall-right",
  "center",
  "entrance",
  "window",
];

/** Zone order in which unplaced looks dress free mannequins. */
export const MANNEQUIN_ZONE_ORDER: readonly Zone[] = [
  "window",
  "entrance",
  "center",
  "wall-back",
  "wall-left",
  "wall-right",
];

export type ResolvedZone = {
  zone: Zone;
  /** True when `zone` is a substitute for the requested zone. */
  fallback: boolean;
};

/**
 * Walks the fallback chain of `target` and returns the first zone for which
 * `isAvailable` holds. `undefined` means the chain is exhausted.
 */
export function resolveZone(
  target: Zone,
  isAvailable: (zone: Zone) => boolean,
): ResolvedZone | undefined {
  if (isAvailable(target)) return { zone: target, fallback: false };
  const substitute = ZONE_FALLBACKS[target].find(isAvailable);
  return substitute ? { zone: substitute, fallback: true } : undefined;
}
