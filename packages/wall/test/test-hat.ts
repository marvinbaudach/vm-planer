import type { Product } from "../src/index.ts";

/**
 * A hat for the tests of the head slot and its rules: no brand sells a hat any more, so a test
 * that needs one lets the catalogue know it (`vi.mock` of `collections/index.ts` with this
 * product). The head slot, `hat` and their rules stay in the code.
 */
export const TEST_HAT: Product = {
  id: "test-hat",
  name: "Testhut",
  category: "hat",
  colorName: "Bordeaux",
  fabric: "Filz",
  fabricLook: "wool felt, matte, soft nap",
  imageUrl: "/wall/collection/test-hat.webp",
  swatch: "#6b1e2b",
};
