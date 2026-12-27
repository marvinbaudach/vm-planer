import type { Collection, Product } from "@vm-planner/wall";

/**
 * No brand sells a hat any more, but the head slot, `hat` and their rules stay in the code. A test
 * of them lets the catalogue know one hat, in Akris's collection:
 *
 *   vi.mock("../../../packages/wall/src/collections/index.ts", async (importOriginal) => {
 *     const { withTestHat } = await import("./support/test-hat.ts");
 *     return withTestHat(await importOriginal());
 *   });
 */
export const TEST_HAT: Product = {
  id: "akris-test-hat",
  name: "Testhut",
  category: "hat",
  colorName: "Bordeaux",
  fabric: "Filz",
  fabricLook: "wool felt, matte, soft nap",
  imageUrl: "/wall/collection/akris-trousers.webp",
  swatch: "#6b1e2b",
};

export const TEST_HAT_BRAND = "akris";

type Catalogue = {
  readonly COLLECTIONS: readonly Collection[];
  readonly DEFAULT_COLLECTION_ID: string;
};

export function withTestHat<T extends Catalogue>(original: T): T {
  const collections = original.COLLECTIONS.map((collection) =>
    collection.id === TEST_HAT_BRAND
      ? { ...collection, products: [...collection.products, TEST_HAT] }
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
