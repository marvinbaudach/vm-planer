import { isAccessory, type Fixture, type Product } from "@vm-planner/wall";

/** The most product photos the render route takes as references. */
export const MAX_REFS = 8;

/**
 * The products to send as references: the placed accessories first (a bag, shoes or a belt is
 * recognised by its shape, so the model needs its photo), then the others, each group by how often
 * it is placed (each occupied slot counts once, whatever its quantity), ties in the order of their
 * first placement (fixtures in their order, slots by index). A product the collection does not
 * know is left out. At most `MAX_REFS`.
 */
export function pickRefs(
  fixtures: readonly Fixture[],
  products: readonly Product[],
): readonly Product[] {
  const counts = new Map<string, number>();
  for (const fixture of fixtures) {
    for (const slot of fixture.slots) {
      if (slot !== null) {
        counts.set(slot.productId, (counts.get(slot.productId) ?? 0) + 1);
      }
    }
  }
  // `Map` keeps the order of first insertion and `sort` is stable, so ties stay in that order.
  const picked = [...counts]
    .sort(([, a], [, b]) => b - a)
    .flatMap(([id]) => products.find((product) => product.id === id) ?? []);
  return [
    ...picked.filter(({ category }) => isAccessory(category)),
    ...picked.filter(({ category }) => !isAccessory(category)),
  ].slice(0, MAX_REFS);
}
