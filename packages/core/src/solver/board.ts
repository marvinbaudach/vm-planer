import type { Slot } from "../schemas/format.ts";
import type { Reason } from "../schemas/solution.ts";
import type { Zone } from "../vocab.ts";

/**
 * Mutable working state of one `solve` call. It never escapes: `solve` turns
 * it into fresh `Placement` values and the inputs are never touched.
 */
export type Board = {
  readonly occupied: Set<string>;
  readonly productSlot: Map<string, Slot>;
  readonly lookSlot: Map<string, Slot>;
  readonly reasons: Map<string, Reason[]>;
  readonly zoneCounts: Map<Zone, number>;
  readonly fixtureCounts: Map<string, number>;
};

export function createBoard(): Board {
  return {
    occupied: new Set(),
    productSlot: new Map(),
    lookSlot: new Map(),
    reasons: new Map(),
    zoneCounts: new Map(),
    fixtureCounts: new Map(),
  };
}

export const productKey = (productId: string): string => `product:${productId}`;
export const lookKey = (lookId: string): string => `look:${lookId}`;

export function isFree(board: Board, slot: Slot): boolean {
  return !board.occupied.has(slot.id);
}

function bump<K>(counts: Map<K, number>, key: K, delta: number): void {
  counts.set(key, (counts.get(key) ?? 0) + delta);
}

export function placeProduct(
  board: Board,
  productId: string,
  slot: Slot,
): void {
  board.occupied.add(slot.id);
  board.productSlot.set(productId, slot);
  bump(board.zoneCounts, slot.zone, 1);
  bump(board.fixtureCounts, slot.fixtureId, 1);
}

export function removeProduct(board: Board, productId: string): void {
  const slot = board.productSlot.get(productId);
  if (!slot) return;
  board.occupied.delete(slot.id);
  board.productSlot.delete(productId);
  bump(board.zoneCounts, slot.zone, -1);
  bump(board.fixtureCounts, slot.fixtureId, -1);
}

export function placeLook(board: Board, lookId: string, slot: Slot): void {
  board.occupied.add(slot.id);
  board.lookSlot.set(lookId, slot);
}

export function addReason(board: Board, key: string, reason: Reason): void {
  const existing = board.reasons.get(key);
  if (existing) existing.push(reason);
  else board.reasons.set(key, [reason]);
}
