import type { Fixture, Lang } from "@vm-planner/wall";
import type { ArrangedPlacement } from "./arrange.ts";

/** The reason of a section the server filled: a repeat of the piece before it. */
export const SPREAD_REASON =
  "Wiederholt das Teil daneben, damit die Stange voll hängt.";

/** The same reason for a page in English. */
export const SPREAD_REASON_EN =
  "Repeats the piece beside it so the rail hangs full.";

const SPREAD_REASONS: Readonly<Record<Lang, string>> = {
  de: SPREAD_REASON,
  en: SPREAD_REASON_EN,
};

/**
 * The sections of one rail, each as the placement it takes: section `s` of `n` takes the piece at
 * index `floor(s * k / n)` of the `k` pieces the model placed, in slot order. The first section
 * that takes a piece carries it whole; every further one repeats it, facing sideways when the
 * piece faces front (the first piece of a rail faces front, the rest hang sideways).
 */
function spreadRail(
  fixture: Fixture,
  pieces: readonly ArrangedPlacement[],
  lang: Lang,
): ArrangedPlacement[] {
  const sections = fixture.columns * fixture.rows;
  const ordered = pieces.toSorted((a, b) => a.slotIndex - b.slotIndex);
  return Array.from({ length: sections }, (_, slotIndex) => {
    const index = Math.floor((slotIndex * ordered.length) / sections);
    const source = ordered[index];
    if (source === undefined) {
      throw new Error("a rail section has no piece to take");
    }
    if (
      slotIndex === 0 ||
      index !== Math.floor(((slotIndex - 1) * ordered.length) / sections)
    ) {
      return { ...source, slotIndex };
    }
    return {
      ...source,
      slotIndex,
      display:
        source.display === "hanging_front" ? "hanging_side" : source.display,
      reason: SPREAD_REASONS[lang],
    };
  });
}

/**
 * No rail stays half empty: where the model left sections of a rail empty, the rail's pieces are
 * spread evenly over all its sections in their order ("jacket, trousers, empty, empty" becomes
 * "jacket, jacket, trousers, trousers"). A rail the model left bare, a rail that is full and every
 * other fixture are untouched. The answer keeps its order, the spread rail standing where its
 * first piece stood. The input is left alone.
 */
export function spreadRails(
  fixtures: readonly Fixture[],
  placements: readonly ArrangedPlacement[],
  lang: Lang = "de",
): ArrangedPlacement[] {
  const spread = new Map<string, ArrangedPlacement[]>();
  for (const fixture of fixtures) {
    if (fixture.type !== "rail") continue;
    const pieces = placements.filter(
      ({ fixtureId }) => fixtureId === fixture.id,
    );
    if (pieces.length > 0 && pieces.length < fixture.columns * fixture.rows) {
      spread.set(fixture.id, spreadRail(fixture, pieces, lang));
    }
  }
  const done = new Set<string>();
  return placements.flatMap((placement) => {
    const rail = spread.get(placement.fixtureId);
    if (rail === undefined) return [placement];
    if (done.has(placement.fixtureId)) return [];
    done.add(placement.fixtureId);
    return rail;
  });
}
