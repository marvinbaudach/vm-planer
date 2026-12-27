import { DEFAULT_HANG, quantityRange } from "./fixture-kinds.ts";
import type { Fixture, Placement } from "./schemas.ts";
import { displaysForProduct, slotTakes } from "./slot-rules.ts";
import { withSlot } from "./with-slot.ts";
import type { Display } from "./vocab.ts";

const DEFAULT_STACK = 3;

const hangs = (display: Display): boolean =>
  display === "hanging_front" || display === "hanging_side";

const slotAt = (fixture: Fixture, slotIndex: number): Placement | null =>
  Number.isInteger(slotIndex) ? (fixture.slots[slotIndex] ?? null) : null;

/** Whether the fixture has a slot at this index; a fraction or a NaN is no slot. */
export const hasSlot = (fixture: Fixture, slotIndex: number): boolean =>
  Number.isInteger(slotIndex) &&
  slotIndex >= 0 &&
  slotIndex < fixture.slots.length;

/**
 * An empty slot gets the product's first allowed display (`displaysForProduct`) with quantity 1
 * (a hanging piece: the quantity of the rail, `railJoinQuantity`); an occupied slot swaps the
 * product and keeps display and quantity where the new product takes them, else it gets its first
 * display with that quantity (a bag on a stack, a garment on a standing bag). A slot that does not take the product (`slotTakes`: trousers on a mannequin's top)
 * leaves the fixture as it is.
 */
export function placeProduct(
  fixture: Fixture,
  slotIndex: number,
  productId: string,
): Fixture {
  if (
    !hasSlot(fixture, slotIndex) ||
    !slotTakes(fixture.type, slotIndex, productId)
  ) {
    return fixture;
  }
  const current = slotAt(fixture, slotIndex);
  if (current?.productId === productId) {
    return fixture;
  }
  const displays = displaysForProduct(fixture.type, productId);
  if (current !== null && displays.includes(current.display)) {
    return withSlot(fixture, slotIndex, { ...current, productId });
  }
  const display = displays[0];
  if (display === undefined) {
    return fixture;
  }
  const occupied = fixture.slots.filter((slot) => slot !== null);
  if (
    displays.includes("folded_stack") &&
    occupied.length > 0 &&
    occupied.every((slot) => slot.display === "folded_stack")
  ) {
    return withSlot(fixture, slotIndex, {
      productId,
      display: "folded_stack",
      quantity: DEFAULT_STACK,
    });
  }
  return withSlot(fixture, slotIndex, {
    productId,
    display,
    quantity: newQuantity(display, occupied),
  });
}

/**
 * The quantity of a piece newly set into a slot: a hanging piece takes the quantity of the first
 * occupied section of a rail whose occupied sections all hang, otherwise `DEFAULT_HANG` (a garment
 * never hangs alone); every other display holds one.
 */
function newQuantity(display: Display, occupied: readonly Placement[]): number {
  if (!hangs(display)) {
    return 1;
  }
  const [first] = occupied;
  return first !== undefined && occupied.every((slot) => hangs(slot.display))
    ? first.quantity
    : DEFAULT_HANG;
}

/**
 * Only a display the placed product takes (`displaysForProduct`) is set. Between the two hanging
 * displays the quantity stays; switching to a folded stack or to a hanging display sets it to 3,
 * every other switch sets it to 1.
 */
export function setDisplay(
  fixture: Fixture,
  slotIndex: number,
  display: Display,
): Fixture {
  const current = slotAt(fixture, slotIndex);
  if (
    current === null ||
    current.display === display ||
    !displaysForProduct(fixture.type, current.productId).includes(display)
  ) {
    return fixture;
  }
  const quantity =
    hangs(current.display) && hangs(display)
      ? current.quantity
      : display === "folded_stack"
        ? DEFAULT_STACK
        : hangs(display)
          ? DEFAULT_HANG
          : 1;
  return withSlot(fixture, slotIndex, { ...current, display, quantity });
}

/**
 * A folded stack or a hanging piece has a quantity; it is rounded, then clamped to the range
 * of its display.
 */
export function setQuantity(
  fixture: Fixture,
  slotIndex: number,
  quantity: number,
): Fixture {
  const current = slotAt(fixture, slotIndex);
  if (current === null || Number.isNaN(quantity)) {
    return fixture;
  }
  const { min, max } = quantityRange(current.display);
  if (min === max) {
    return fixture;
  }
  const clamped = Math.min(Math.max(Math.round(quantity), min), max);
  if (clamped === current.quantity) {
    return fixture;
  }
  return withSlot(fixture, slotIndex, { ...current, quantity: clamped });
}

export function clearSlot(fixture: Fixture, slotIndex: number): Fixture {
  if (slotAt(fixture, slotIndex) === null) {
    return fixture;
  }
  return withSlot(fixture, slotIndex, null);
}
