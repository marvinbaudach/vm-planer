import {
  ZONE_NAMES,
  type Catalog,
  type Category,
  type Scope,
  type Selector,
  type Tag,
} from "@vm-planner/core";

const CATEGORY_LABELS: Readonly<Record<Category, string>> = {
  outerwear: "outerwear",
  knit: "knitwear",
  top: "tops",
  trousers: "trousers",
  dress: "dresses",
};

export function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category];
}

/** "a", "a and b", "a, b and c". */
export function joinList(items: readonly string[], joiner = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${joiner} ${items.at(-1) ?? ""}`;
}

const tagPhrase = (tags: readonly Tag[]): string =>
  `tagged ${joinList(tags, "or")}`;

/**
 * A lower-case noun phrase for what a selector picks: "knitwear",
 * "pieces tagged hero", "all pieces". AND across fields, OR within one.
 */
export function selectorLabel(selector: Selector, catalog: Catalog): string {
  const productIds = selector.productIds ?? [];
  const categories = selector.categories ?? [];
  const tags = selector.tags ?? [];

  if (productIds.length + categories.length + tags.length === 0) {
    return "all pieces";
  }
  const categoryNames = joinList(categories.map(categoryLabel), "or");
  const productNames = joinList(
    productIds.map(
      (id) => catalog.products.find((p) => p.id === id)?.name ?? id,
    ),
    "or",
  );
  const subject =
    productIds.length > 0
      ? categories.length > 0
        ? `${productNames} in ${categoryNames}`
        : productNames
      : categories.length > 0
        ? categoryNames
        : "pieces";
  return tags.length > 0 ? `${subject} ${tagPhrase(tags)}` : subject;
}

/** "across the whole store" or "in the window and entrance". */
export function scopeLabel(scope: Scope): string {
  const zones = scope.zones ?? [];
  if (zones.length === 0) return "across the whole store";
  return `in the ${joinList(zones.map((zone) => ZONE_NAMES[zone]))}`;
}
