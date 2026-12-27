import type { Product } from "@vm-planner/wall";

const accessory = (
  id: string,
  category: "bag" | "shoes" | "belt",
  name: string,
): Product => ({
  id,
  name,
  category,
  colorName: "Camel",
  fabric: "Leder",
  fabricLook: "smooth calf leather, matte",
  imageUrl: `/wall/collection/${id}.webp`,
  swatch: "#b98a54",
});

/** One accessory per category for the page's tests; no test depends on a brand's own range. */
export const TEST_BAG = accessory("test-bag", "bag", "Testtasche");
export const TEST_SHOES = accessory("test-shoes", "shoes", "Testschuhe");
export const TEST_BELT = accessory("test-belt", "belt", "Testguertel");
