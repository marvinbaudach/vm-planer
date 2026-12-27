import { displaysFor, isAccessory } from "./accessories.ts";
import { productById } from "./collections/index.ts";
import { allowsDisplay } from "./fixture-kinds.ts";
import type { Display, FixtureType, ProductCategory } from "./vocab.ts";

/** What is worn on the legs: trousers and skirts. */
const BOTTOMS: ReadonlySet<ProductCategory> = new Set(["trousers", "skirt"]);

/** A mannequin's slots: the upper body first, the legs second, the head third. */
const MANNEQUIN_BOTTOM_SLOT = 1;
export const MANNEQUIN_HEAD_SLOT = 2;

/**
 * Why a slot does not take a product: a bottom on a mannequin's upper body, a piece that is not
 * a bottom on its legs, a hat anywhere but on a mannequin's head, another piece on its head, or
 * an accessory anywhere but on a table or a shelf.
 */
export type SlotRefusal =
  | "bottomOnTop"
  | "topOnBottom"
  | "hatOffHead"
  | "headNotHat"
  | "accessoryOffSurface";

/**
 * Why a slot of this fixture type does not take the product, or `null` when it does. An accessory
 * (a bag, shoes, a belt) goes on a table or a shelf only. A mannequin's slot 0 takes everything
 * else but a bottom or a hat, slot 1 only a bottom, slot 2 only a hat; every other fixture takes
 * everything else but a hat. The product is looked up in every collection; one that none knows
 * has no category to judge by and is taken.
 */
export function slotRefusal(
  type: FixtureType,
  slotIndex: number,
  productId: string,
): SlotRefusal | null {
  const category = productById(productId)?.category;
  if (category === undefined) {
    return null;
  }
  if (isAccessory(category)) {
    return allowsDisplay(type, "standing") ? null : "accessoryOffSurface";
  }
  const hat = category === "hat";
  if (type !== "mannequin") {
    return hat ? "hatOffHead" : null;
  }
  if (slotIndex === MANNEQUIN_HEAD_SLOT) {
    return hat ? null : "headNotHat";
  }
  if (hat) {
    return "hatOffHead";
  }
  const bottom = BOTTOMS.has(category);
  if (bottom === (slotIndex === MANNEQUIN_BOTTOM_SLOT)) {
    return null;
  }
  return bottom ? "bottomOnTop" : "topOnBottom";
}

/** Whether a slot of this fixture type takes the product (`slotRefusal` gives no reason). */
export const slotTakes = (
  type: FixtureType,
  slotIndex: number,
  productId: string,
): boolean => slotRefusal(type, slotIndex, productId) === null;

/**
 * The displays a slot of this fixture type takes for the product (`displaysFor` by its category);
 * a product that no collection knows is a garment.
 */
export const displaysForProduct = (
  type: FixtureType,
  productId: string,
): readonly Display[] => displaysFor(type, productById(productId)?.category);
