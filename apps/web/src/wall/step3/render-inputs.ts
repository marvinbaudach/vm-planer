import type {
  Arrangement,
  Figure,
  Fixture,
  Product,
  Region,
} from "@vm-planner/wall";
import { ALL_PRODUCTS } from "@vm-planner/wall";
import type { RefImage } from "../api.ts";
import { buildArrangement } from "./arrangement.ts";
import { pickRefs } from "./refs.ts";
import { exportSketch } from "./sketch-export.ts";

export type RenderInputs = {
  readonly sketch: Blob;
  readonly refs: readonly RefImage[];
  /** Every fixture of the area in words, with pieces or without, for the render prompt. */
  readonly arrangement: Arrangement;
};

/** What the page sends besides the photo: the sketch, the product photos and the arrangement in words. */
export type PrepareRender = (input: {
  /** The cleared photo. */
  readonly photo: Blob;
  readonly region: Region;
  readonly fixtures: readonly Fixture[];
  /** The figure of the mannequins: the brand's. */
  readonly figure?: Figure;
}) => Promise<RenderInputs>;

/** The bytes behind a url, or `undefined` when they cannot be had. */
export type FetchImage = (url: string) => Promise<Blob | undefined>;

/** `FetchImage` on the page's own `fetch`. */
export const fetchImage: FetchImage = async (url) => {
  try {
    const response = await fetch(url);
    return response.ok ? await response.blob() : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The photos of the products placed most often, each with its name, its colour name and its fabric look. A
 * reference whose photo cannot be fetched is left out, with its name.
 */
export async function fetchRefs(
  fetchBlob: FetchImage,
  fixtures: readonly Fixture[],
  products: readonly Product[],
): Promise<readonly RefImage[]> {
  const fetched = await Promise.all(
    pickRefs(fixtures, products).map(async (product) => ({
      name: product.name,
      look: product.fabricLook,
      colorName: product.colorName,
      blob: await fetchBlob(product.imageUrl),
    })),
  );
  return fetched.flatMap(({ name, look, colorName, blob }) =>
    blob === undefined
      ? []
      : [{ name, colorName, blob, ...(look === undefined ? {} : { look }) }],
  );
}

/**
 * Draws the sketch, fetches the photos of the products placed most often and words the
 * arrangement. The references are optional, the sketch is not (it rejects when it cannot be
 * drawn).
 */
export function createPrepareRender(
  fetchBlob: FetchImage,
  products: readonly Product[] = ALL_PRODUCTS,
): PrepareRender {
  return async ({ photo, region, fixtures, figure }) => {
    const [sketch, refs] = await Promise.all([
      exportSketch({
        photo,
        region,
        fixtures,
        products,
        ...(figure === undefined ? {} : { figure }),
        fetchImage: fetchBlob,
      }),
      fetchRefs(fetchBlob, fixtures, products),
    ]);
    return {
      sketch,
      refs,
      arrangement: buildArrangement(fixtures, products),
    };
  };
}
