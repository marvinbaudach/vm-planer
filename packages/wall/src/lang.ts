import { z } from "zod";
import type { Collection } from "./collections/index.ts";
import type { Product, ProductText } from "./schemas.ts";

/** The two languages of the wall configurator; German is the default. */
export const LangSchema = z.enum(["de", "en"]);
export type Lang = z.infer<typeof LangSchema>;

/**
 * A product's name, colour and fabric in the given language. A product without `en` (only a test
 * literal is one) answers its German fields in English too.
 */
export function productText(product: Product, lang: Lang): ProductText {
  if (lang === "en" && product.en !== undefined) {
    return product.en;
  }
  return {
    name: product.name,
    colorName: product.colorName,
    ...(product.fabric === undefined ? {} : { fabric: product.fabric }),
  };
}

/** A collection's line under the brand and its example guideline in the given language. */
export function collectionText(
  collection: Collection,
  lang: Lang,
): { readonly style: string; readonly guideline: string } {
  return lang === "en"
    ? collection.en
    : { style: collection.style, guideline: collection.guideline };
}
