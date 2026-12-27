import type { Collection, Product } from "@vm-planner/wall";

const accessory = (
  id: string,
  category: "bag" | "shoes" | "belt",
  name: string,
  colorName: string,
): Product => ({
  id,
  name,
  category,
  colorName,
  fabric: "Leder",
  fabricLook: "smooth calf leather, matte",
  imageUrl: "/wall/collection/akris-trousers.webp",
  swatch: "#b98a54",
});

/**
 * The accessory rules do not depend on a brand's own range. A test of
 * them lets the catalogue know one of each, in Akris's collection (after `withTestHat` where the
 * hat is wanted too):
 *
 *   vi.mock("../../../packages/wall/src/collections/index.ts", async (importOriginal) => {
 *     const { withTestAccessories } = await import("./support/test-accessories.ts");
 *     return withTestAccessories(await importOriginal());
 *   });
 */
export const TEST_BAG = accessory(
  "akris-test-bag",
  "bag",
  "Testtasche",
  "Camel",
);
export const TEST_SHOES = accessory(
  "akris-test-shoes",
  "shoes",
  "Testschuhe",
  "Weiss",
);
export const TEST_BELT = accessory(
  "akris-test-belt",
  "belt",
  "Testguertel",
  "Schwarz",
);
export const TEST_ACCESSORIES: readonly Product[] = [
  TEST_BAG,
  TEST_SHOES,
  TEST_BELT,
];

const TEST_BRAND = "akris";

type Catalogue = {
  readonly COLLECTIONS: readonly Collection[];
  readonly DEFAULT_COLLECTION_ID: string;
};

export function withTestAccessories<T extends Catalogue>(original: T): T {
  const collections = original.COLLECTIONS.map((collection) =>
    collection.id === TEST_BRAND
      ? {
          ...collection,
          products: [...collection.products, ...TEST_ACCESSORIES],
        }
      : collection,
  );
  const collectionById = (id: string): Collection =>
    collections.find((collection) => collection.id === id) ??
    (collections.find(
      (collection) => collection.id === original.DEFAULT_COLLECTION_ID,
    ) as Collection);
  const products = collections.flatMap(({ products: own }) => own);
  return {
    ...original,
    COLLECTIONS: collections,
    collectionById,
    ALL_PRODUCTS: products,
    productById: (id: string) => products.find((product) => product.id === id),
    collectionOf: (project: { collectionId?: string }) =>
      collectionById(project.collectionId ?? original.DEFAULT_COLLECTION_ID),
    standardsOf: (id: string | undefined) =>
      collections.find((collection) => collection.id === id)?.standards,
  };
}
