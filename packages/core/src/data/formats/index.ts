import type { StoreFormat } from "../../schemas/format.ts";
import type { StoreFormatId } from "../../vocab.ts";
import { flagship } from "./flagship.ts";
import { shopInShop } from "./shop-in-shop.ts";
import { store } from "./store.ts";

export { flagship, shopInShop, store };

/** The three store formats, keyed by id. */
export const FORMATS: Readonly<Record<StoreFormatId, StoreFormat>> = {
  flagship,
  store,
  "shop-in-shop": shopInShop,
};
