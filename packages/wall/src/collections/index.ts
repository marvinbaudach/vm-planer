import type { Product, ProductText, Project } from "../schemas.ts";
import type { CollectionId } from "../vocab.ts";
import { AKRIS } from "./akris.ts";
import { BOSS } from "./boss.ts";
import { MAXMARA } from "./maxmara.ts";
import { RALPHLAUREN } from "./ralphlauren.ts";

/**
 * What a real brand fixes about its shop, as English words that the render and the check write
 * into their prompts. Not shown on the page, not editable. Each part is optional: a brand
 * without it gets today's wording.
 */
export type BrandStandards = {
  /** The brand's own mannequin. Replaces the plain figure's words. */
  readonly mannequin?: string;
  /** What a dressed mannequin wears on its feet. Absent: bare feet, as today. */
  readonly mannequinShoes?: string;
  /** How a pair of trousers hangs on a rail; follows «each». */
  readonly trousersHanging?: string;
  /** Set where `trousersHanging` folds them over the bar at half length: the sketch then draws them so. */
  readonly trousersFolded?: boolean;
  /** The hangers on the brand's rails, as a noun phrase: "slim black hangers with a black hook". */
  readonly hangers?: string;
};

/** The longest a single standard may be, in characters. */
export const MAX_STANDARD_CHARS = 200;

/** Whom a brand dresses: the figure its mannequins have in the sketch. */
export type Figure = "woman" | "man";

/** A brand's product: the English text is required here, so a product without it fails `tsc`. */
export type BrandProduct = Product & { readonly en: ProductText };

/** One brand with one style: its products and the example guideline that names them. */
export type Collection = {
  readonly id: CollectionId;
  readonly brand: string;
  /** The line under the brand's radio button, German; `en.style` is the English one. */
  readonly style: string;
  readonly figure: Figure;
  readonly products: readonly Product[];
  /** The example guideline, German, within `MAX_WALL_GUIDELINE_CHARS`; `en.guideline` is the English one, within it too. */
  readonly guideline: string;
  /** The line under the brand and the example guideline, in English. */
  readonly en: { readonly style: string; readonly guideline: string };
  /** The brand's fixed standards; absent for a brand without any. */
  readonly standards?: BrandStandards;
  readonly wordmark: {
    readonly imageUrl: string;
    readonly aspect: number;
    readonly ink: string;
    /** `#rrggbb`: a plate behind the wordmark, as the brand's label sits on one. */
    readonly plate?: string;
  };
};

/** In the order the sidebar offers them. */
export const COLLECTIONS: readonly Collection[] = [
  BOSS,
  MAXMARA,
  RALPHLAUREN,
  AKRIS,
];

export const DEFAULT_COLLECTION_ID: CollectionId = "boss";

export const collectionById = (id: CollectionId): Collection =>
  COLLECTIONS.find((collection) => collection.id === id) ?? BOSS;

/** Whether the brand of this product folds its trousers over the bar of the hanger (`trousersFolded`). */
export const foldsTrousers = (productId: string): boolean =>
  COLLECTIONS.find(({ products }) =>
    products.some(({ id }) => id === productId),
  )?.standards?.trousersFolded === true;

/** The figure of the default brand, for a caller that names none. */
export const DEFAULT_FIGURE: Figure = collectionById(
  DEFAULT_COLLECTION_ID,
).figure;

/** Every product of every collection: what looks up a piece that is already placed searches. */
export const ALL_PRODUCTS: readonly Product[] = COLLECTIONS.flatMap(
  ({ products }) => products,
);

const PRODUCTS_BY_ID: ReadonlyMap<string, Product> = new Map(
  ALL_PRODUCTS.map((product) => [product.id, product]),
);

export const productById = (id: string): Product | undefined =>
  PRODUCTS_BY_ID.get(id);

/** The project's collection; BOSS when it names none. */
export const collectionOf = (
  project: Pick<Project, "collectionId">,
): Collection => collectionById(project.collectionId ?? DEFAULT_COLLECTION_ID);

/** The standards of a collection id; `undefined` for an unknown id or a brand without any. */
export const standardsOf = (
  id: string | undefined,
): BrandStandards | undefined =>
  COLLECTIONS.find((collection) => collection.id === id)?.standards;
