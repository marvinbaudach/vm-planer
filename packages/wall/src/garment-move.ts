import { MAX_STACK, raiseHangingQuantity } from "./fixture-kinds.ts";
import { hasSlot } from "./placements.ts";
import {
  displaysForProduct,
  slotRefusal,
  slotTakes,
  type SlotRefusal,
} from "./slot-rules.ts";
import type { Placement, Project } from "./schemas.ts";
import type { FixtureType } from "./vocab.ts";
import { withSlot } from "./with-slot.ts";

/** One slot of the project: a fixture and the index of the slot in it. */
export type SlotRef = {
  readonly fixtureId: string;
  readonly slotIndex: number;
};

/**
 * The placement as a slot of this fixture type takes it: unchanged when the type allows its
 * display for the product, otherwise with the product's first display and its quantity: 3 for a
 * hanging display, else 1.
 */
export function fitPlacement(
  placement: Placement,
  type: FixtureType,
): Placement {
  const displays = displaysForProduct(type, placement.productId);
  if (displays.includes(placement.display)) {
    return placement;
  }
  const display = displays[0];
  return display === undefined
    ? placement
    : {
        productId: placement.productId,
        display,
        quantity: raiseHangingQuantity(display, 1),
      };
}

/**
 * What carrying a stack onto a stack of the same product comes to: `merged`, the target with
 * the pieces that fit and what stays behind in the source (`null` when all moved), or `full`,
 * where no piece can move.
 */
export type StackMerge =
  | {
      readonly kind: "merged";
      readonly target: Placement;
      readonly rest: Placement | null;
    }
  | { readonly kind: "full" };

/**
 * Merges the stack `moving` into the stack `target`, or `null` when the pair is not two
 * `folded_stack`s of one product (then the swap and move rules apply). As many pieces move as
 * the target has room for (`MAX_STACK`); a rest of one piece is not a stack, so one piece fewer
 * moves and the rest is two. When no piece can move (the target is full, or the room is one piece
 * and the rest would be one) the answer is `full`.
 */
export function mergeStacks(
  moving: Placement,
  target: Placement,
): StackMerge | null {
  if (
    moving.display !== "folded_stack" ||
    target.display !== "folded_stack" ||
    moving.productId !== target.productId
  ) {
    return null;
  }
  const room = Math.min(moving.quantity, MAX_STACK - target.quantity);
  const moved = moving.quantity - room === 1 ? room - 1 : room;
  if (moved <= 0) {
    return { kind: "full" };
  }
  const left = moving.quantity - moved;
  return {
    kind: "merged",
    target: { ...target, quantity: target.quantity + moved },
    rest: left === 0 ? null : { ...moving, quantity: left },
  };
}

/** A move that a slot does not take: the garment that would land there, and why it cannot. */
export type MoveRefusal = {
  readonly productId: string;
  readonly refusal: SlotRefusal;
};

/**
 * Why `moveGarment` leaves the project as it is because of the slot rule (`slotRefusal`), or
 * `null` when it moves, or leaves the project for another reason (a stack that is full,
 * `mergeStacks`). The garment that is moved is judged first, then the one it displaces, which
 * would go the other way in the swap.
 */
export function moveRefusal(
  project: Project,
  from: SlotRef,
  to: SlotRef,
): MoveRefusal | null {
  const source = project.fixtures.find(({ id }) => id === from.fixtureId);
  const target = project.fixtures.find(({ id }) => id === to.fixtureId);
  const moving = source?.slots[from.slotIndex] ?? null;
  if (source === undefined || target === undefined || moving === null) {
    return null;
  }
  const displaced = target.slots[to.slotIndex] ?? null;
  const refusal = slotRefusal(target.type, to.slotIndex, moving.productId);
  if (refusal !== null) {
    return { productId: moving.productId, refusal };
  }
  const swapRefusal =
    displaced === null
      ? null
      : slotRefusal(source.type, from.slotIndex, displaced.productId);
  return displaced !== null && swapRefusal !== null
    ? { productId: displaced.productId, refusal: swapRefusal }
    : null;
}

/**
 * Moves the garment of slot `from` to slot `to`, which may be on another fixture. An empty
 * target takes it; an occupied target and the source swap their garments, so none is lost.
 * Two stacks of one product merge instead (`mergeStacks`): the target gets the pieces that fit
 * and the source keeps the rest, or is emptied; when no piece fits the project itself comes back.
 * Each garment keeps its display and quantity where its new slot allows them, and otherwise
 * gets the type's first display (`fitPlacement`). An empty or missing source, a missing target
 * and the same slot twice give the project itself, and so does a move that a slot does not
 * take (`slotTakes`): trousers to a mannequin's top, a top to its bottom, in either direction
 * of a swap. A merge is never a slot refusal (`moveRefusal` is `null` for it).
 */
export function moveGarment(
  project: Project,
  from: SlotRef,
  to: SlotRef,
): Project {
  const source = project.fixtures.find(({ id }) => id === from.fixtureId);
  const target = project.fixtures.find(({ id }) => id === to.fixtureId);
  if (
    source === undefined ||
    target === undefined ||
    !hasSlot(source, from.slotIndex) ||
    !hasSlot(target, to.slotIndex) ||
    (from.fixtureId === to.fixtureId && from.slotIndex === to.slotIndex)
  ) {
    return project;
  }
  const moving = source.slots[from.slotIndex] ?? null;
  if (moving === null) {
    return project;
  }
  const displaced = target.slots[to.slotIndex] ?? null;
  if (
    !slotTakes(target.type, to.slotIndex, moving.productId) ||
    (displaced !== null &&
      !slotTakes(source.type, from.slotIndex, displaced.productId))
  ) {
    return project;
  }
  const merge = displaced === null ? null : mergeStacks(moving, displaced);
  if (merge?.kind === "full") {
    return project;
  }
  return {
    ...project,
    fixtures: project.fixtures.map((fixture) => {
      let next = fixture;
      if (fixture.id === from.fixtureId) {
        next = withSlot(
          next,
          from.slotIndex,
          merge !== null
            ? merge.rest
            : displaced === null
              ? null
              : fitPlacement(displaced, fixture.type),
        );
      }
      if (fixture.id === to.fixtureId) {
        next = withSlot(
          next,
          to.slotIndex,
          merge !== null ? merge.target : fitPlacement(moving, fixture.type),
        );
      }
      return next;
    }),
  };
}
