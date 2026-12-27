import type { Catalog, Product } from "./schemas/catalog.ts";
import type { Selector } from "./schemas/rules.ts";

/** AND across fields, OR within a field. An omitted or empty selector selects all. */
export function matchSelector(product: Product, selector: Selector): boolean {
  const { productIds, categories, tags } = selector;
  if (productIds && productIds.length > 0 && !productIds.includes(product.id))
    return false;
  if (
    categories &&
    categories.length > 0 &&
    !categories.includes(product.category)
  )
    return false;
  if (
    tags &&
    tags.length > 0 &&
    !tags.some((tag) => product.tags.includes(tag))
  )
    return false;
  return true;
}

/** Trim, then collapse whitespace runs to a single space. */
export function normalizeGuideline(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

export type CompactCatalog = {
  version: string;
  products: {
    id: string;
    name: string;
    category: Product["category"];
    color: Product["color"];
    tags: Product["tags"];
    presentations: Product["presentations"];
  }[];
  looks: { id: string; name: string; productIds: string[] }[];
};

/** The prompt payload: everything the model needs, no asset URLs. */
export function compactCatalog(catalog: Catalog): CompactCatalog {
  return {
    version: catalog.version,
    products: catalog.products.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      color: { hex: p.color.hex, lightness: p.color.lightness },
      tags: [...p.tags],
      presentations: [...p.presentations],
    })),
    looks: catalog.looks.map((l) => ({
      id: l.id,
      name: l.name,
      productIds: [...l.productIds],
    })),
  };
}
