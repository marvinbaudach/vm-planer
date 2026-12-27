import {
  MANNEQUIN_HEAD_SLOT,
  productById,
  slotTakes,
  type Fixture,
  type SlotRef,
} from "@vm-planner/wall";
import { currentLang } from "../lang.ts";
import type { Selection } from "../store-types.ts";
import { DRESSING_TEXT } from "./text-bar.ts";

/** A mannequin with nothing on it: no item in any of its slots. */
export const isUndressed = (fixture: Fixture): boolean =>
  fixture.type === "mannequin" && fixture.slots.every((slot) => slot === null);

export const undressedCount = (fixtures: readonly Fixture[]): number =>
  fixtures.filter(isUndressed).length;

/** The line for the footer; `null` when every mannequin wears something. */
export function undressedHint(count: number): string | null {
  if (count === 0) {
    return null;
  }
  const t = DRESSING_TEXT[currentLang()];
  return count === 1 ? t.oneUndressed : t.manyUndressed(count);
}

const isHead = (fixture: Fixture, slotIndex: number): boolean =>
  fixture.type === "mannequin" && slotIndex === MANNEQUIN_HEAD_SLOT;

/**
 * The first body slot of a mannequin that holds nothing, or `null` (also for other types). An
 * empty head is never missing and never the next place: only a hat's own click looks for it.
 */
export function firstEmptySlot(fixture: Fixture): number | null {
  if (fixture.type !== "mannequin") {
    return null;
  }
  const index = fixture.slots.findIndex(
    (slot, slotIndex) => slot === null && !isHead(fixture, slotIndex),
  );
  return index === -1 ? null : index;
}

/** The empty slots of a fixture; a mannequin's empty head only when `withHead`. */
const emptySlotsOf = (fixture: Fixture, withHead = false): readonly SlotRef[] =>
  fixture.slots.flatMap((slot, slotIndex) =>
    slot === null && (withHead || !isHead(fixture, slotIndex))
      ? [{ fixtureId: fixture.id, slotIndex }]
      : [],
  );

/**
 * Where a click on a product goes when no slot is selected: the first empty slot that takes it
 * (`slotTakes`), fixtures in order, slots in order; `null` when the wall has none.
 */
export function firstFreeSlotFor(
  fixtures: readonly Fixture[],
  productId: string,
): SlotRef | null {
  return (
    fixtures
      .flatMap((fixture) =>
        emptySlotsOf(fixture, true).filter(({ slotIndex }) =>
          slotTakes(fixture.type, slotIndex, productId),
        ),
      )
      .at(0) ?? null
  );
}

/**
 * Where a click on a product goes: the selected slot, else the first free slot that takes it. A
 * hat is the exception: a selected slot that does not take it (any but a mannequin's head, such
 * as the slot an added mannequin starts with) does not send it there, it goes to the first free
 * head. Any other refused piece stays on the selected slot, so the click says why it does not fit.
 * `null` when nothing is free.
 */
export function clickTarget(
  fixtures: readonly Fixture[],
  selection: Selection | null,
  productId: string,
): SlotRef | null {
  if (selection !== null && selection.slotIndex !== null) {
    const selected = {
      fixtureId: selection.fixtureId,
      slotIndex: selection.slotIndex,
    };
    const fixture = fixtures.find(({ id }) => id === selected.fixtureId);
    const hat = productById(productId)?.category === "hat";
    if (
      fixture === undefined ||
      !hat ||
      slotTakes(fixture.type, selected.slotIndex, productId)
    ) {
      return selected;
    }
  }
  return firstFreeSlotFor(fixtures, productId);
}

/**
 * The slot to select after a product was placed on `placed` (`fixtures` already updated): when
 * the placement filled an empty slot, the next empty slot of that fixture after the placed one
 * (wrapping), else the first empty slot of the other fixtures, the following ones first;
 * otherwise (a replacement, or nothing is empty) the slot that was placed on.
 */
export function slotAfterPlacing(
  fixtures: readonly Fixture[],
  placed: SlotRef,
  filledEmpty: boolean,
): SlotRef {
  const at = fixtures.findIndex(({ id }) => id === placed.fixtureId);
  const fixture = fixtures[at];
  if (!filledEmpty || fixture === undefined) {
    return placed;
  }
  const empties = emptySlotsOf(fixture);
  const sameFixture = [
    ...empties.filter(({ slotIndex }) => slotIndex > placed.slotIndex),
    ...empties.filter(({ slotIndex }) => slotIndex < placed.slotIndex),
  ];
  const others = [...fixtures.slice(at + 1), ...fixtures.slice(0, at)].flatMap(
    (other) => emptySlotsOf(other),
  );
  return [...sameFixture, ...others].at(0) ?? placed;
}

/**
 * What a press on a fixture's tag selects: a mannequin with an empty slot selects that slot, so
 * the next click on the collection dresses it; anything else selects the fixture alone.
 */
export function tagSelection(fixture: Fixture): Selection {
  return { fixtureId: fixture.id, slotIndex: firstEmptySlot(fixture) };
}

/** The one line that says how to dress a mannequin, over its selection bar. */
export const dressHint = (): string => DRESSING_TEXT[currentLang()].hint;
