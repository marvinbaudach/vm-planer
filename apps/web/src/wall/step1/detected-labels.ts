import type { DetectedFixture } from "@vm-planner/wall";
import { fixtureTypeName } from "../fixture-names.ts";
import { currentLang } from "../lang.ts";
import { PLACE_TEXT } from "./text-guide.ts";

const THIRD = 1 / 3;
const TWO_THIRDS = 2 / 3;
const HALF = 0.5;

/** "links", "Mitte" or "rechts" (in English "left", "middle", "right"): by the centre of the entry in thirds of the frame. */
function placeOf(entry: DetectedFixture): string {
  const centre = entry.x + entry.width * HALF;
  const text = PLACE_TEXT[currentLang()];
  if (centre < THIRD) {
    return text.left;
  }
  return centre < TWO_THIRDS ? text.middle : text.right;
}

export type DetectedName = {
  /** "Kleiderstange", or "Kleiderstange 2" when the name below repeats in the list. */
  readonly label: string;
  /** "Kleiderstange · links" (with the ordinal when needed): unique within the list. */
  readonly name: string;
  readonly place: string;
};

/**
 * The name of every entry by id. Two entries of one type in the same third would read alike, so
 * those get an ordinal, counted in list order ("Kleiderstange 1 · links", "Kleiderstange 2 ·
 * links"); the rest keep the plain name.
 */
export function detectedNames(
  entries: readonly DetectedFixture[],
): ReadonlyMap<string, DetectedName> {
  const plain = entries.map((entry) => ({
    id: entry.id,
    base: fixtureTypeName(entry.type),
    place: placeOf(entry),
  }));
  const total = new Map<string, number>();
  const seen = new Map<string, number>();
  const key = (item: (typeof plain)[number]): string =>
    `${item.base} · ${item.place}`;
  plain.forEach((item) => {
    total.set(key(item), (total.get(key(item)) ?? 0) + 1);
  });
  return new Map(
    plain.map((item) => {
      const ordinal = (seen.get(key(item)) ?? 0) + 1;
      seen.set(key(item), ordinal);
      const label =
        (total.get(key(item)) ?? 0) > 1
          ? `${item.base} ${String(ordinal)}`
          : item.base;
      return [
        item.id,
        { label, name: `${label} · ${item.place}`, place: item.place },
      ];
    }),
  );
}
