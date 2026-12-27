import type { Arrangement } from "@vm-planner/wall";
import { COLLECTIONS, collectionById } from "@vm-planner/wall";
import { BOSS, BOSS_BAD_RUN, BOSS_BAD_RUN_REFS } from "./boss-bad-run.ts";

/**
 * The arrangement of the bad run with the products of another brand in the places of BOSS's:
 * each BOSS product becomes an unused product of the same category (else any unused one), so the
 * other brand hangs its own trousers on the rail.
 */
export function wallFor(id: (typeof COLLECTIONS)[number]["id"]): {
  arrangement: Arrangement;
  refs: readonly string[];
} {
  const { products } = collectionById(id);
  const used = new Set<string>();
  const mapped = new Map<string, string>();
  for (const name of BOSS_BAD_RUN_REFS) {
    const category = BOSS.products.find(
      (product) => product.name === name,
    )?.category;
    const pick =
      products.find(
        (product) => product.category === category && !used.has(product.name),
      ) ?? products.find((product) => !used.has(product.name));
    if (pick === undefined) {
      throw new Error(`No product left for ${name}`);
    }
    used.add(pick.name);
    mapped.set(name, pick.name);
  }
  const rename = (name: string): string => mapped.get(name) ?? name;
  return {
    arrangement: BOSS_BAD_RUN.map((fixture) => ({
      ...fixture,
      pieces: fixture.pieces.map((piece) => ({
        ...piece,
        product: rename(piece.product),
      })),
    })),
    refs: BOSS_BAD_RUN_REFS.map(rename),
  };
}
