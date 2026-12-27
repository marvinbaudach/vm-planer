import { FIXTURE_KINDS } from "./fixture-kinds.ts";
import type { Display, FixtureType, ProductCategory } from "./vocab.ts";

const ACCESSORY_CATEGORIES = ["bag", "shoes", "belt"] as const;

/** What is neither worn nor folded but stands on its own: bags, shoes and belts. */
export type AccessoryCategory = (typeof ACCESSORY_CATEGORIES)[number];

/** The categories whose products are accessories. */
export const ACCESSORIES: ReadonlySet<ProductCategory> =
  new Set<ProductCategory>(ACCESSORY_CATEGORIES);

/** Whether the category is an accessory; a product no collection knows has none and counts as a garment. */
export const isAccessory = (
  category: ProductCategory | undefined,
): category is AccessoryCategory =>
  category !== undefined && ACCESSORIES.has(category);

/**
 * The size of an accessory as it stands, in cm: a bag, a pair of shoes in three-quarter view and
 * a rolled belt with its buckle on top. The sketch draws the photo's cut-out in a box of this
 * proportion standing on the slot's floor line.
 */
export const ACCESSORY_BOX: Readonly<
  Record<AccessoryCategory, { readonly width: number; readonly height: number }>
> = {
  bag: { width: 34, height: 26 },
  shoes: { width: 30, height: 13 },
  belt: { width: 12, height: 7 },
};

/**
 * The displays a product of this category takes on a fixture of this type: an accessory only
 * `standing`, and only where the type allows it (table and shelf), a garment every display of the
 * type but `standing`. A category of `undefined` (a product no collection knows) is a garment.
 */
export function displaysFor(
  type: FixtureType,
  category: ProductCategory | undefined,
): readonly Display[] {
  const allowed = FIXTURE_KINDS[type].allowedDisplays;
  return isAccessory(category)
    ? allowed.filter((display) => display === "standing")
    : allowed.filter((display) => display !== "standing");
}
