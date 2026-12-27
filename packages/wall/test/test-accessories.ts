import type { Product } from "../src/index.ts";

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

/**
 * One accessory per category for the tests of the rules: no test depends on a brand's own range. A test that needs
 * them lets the catalogue know them (`vi.mock` of `collections/index.ts` with these products).
 */
export const TEST_BAG = accessory("test-bag", "bag", "Testtasche");
export const TEST_SHOES = accessory("test-shoes", "shoes", "Testschuhe");
export const TEST_BELT = accessory("test-belt", "belt", "Testguertel");
export const TEST_ACCESSORIES: readonly Product[] = [
  TEST_BAG,
  TEST_SHOES,
  TEST_BELT,
];
