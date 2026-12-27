import {
  collectionById,
  isAccessory,
  type CollectionId,
} from "@vm-planner/wall";

/**
 * The collection the page tests stock and read: the products they place, the names they look for
 * and the guideline they show. One place to name it, so that the tests do not depend on the
 * default brand.
 */
export const TEST_COLLECTION_ID: CollectionId = "boss";
export const TEST_COLLECTION = collectionById(TEST_COLLECTION_ID);
/** Every product of the brand, the accessories too: what the example layout places. */
export const PRODUCTS = TEST_COLLECTION.products;
/** The brand's eight garments; the tests that stock walls take one product per slot from these. */
export const COLLECTION = TEST_COLLECTION.products.filter(
  ({ category }) => !isAccessory(category),
);
export const COLLECTION_BRAND = TEST_COLLECTION.brand;
export const EXAMPLE_GUIDELINE = TEST_COLLECTION.guideline;
