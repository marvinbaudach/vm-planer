import { productText, type Product } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";

type Props = {
  readonly productId: string;
  /** `undefined` for a product the collection does not know. */
  readonly product: Product | undefined;
};

/** A product in the guide: a small photo, its name and its colour. */
export function GuideProduct({ productId, product }: Props): ReactElement {
  const lang = useLang();
  const text = product === undefined ? undefined : productText(product, lang);
  return (
    <span className="flex items-center gap-3">
      {product === undefined ? null : (
        <img
          src={product.imageUrl}
          alt=""
          className="size-10 shrink-0 object-contain"
        />
      )}
      <span>
        {text?.name ?? productId}
        {product === undefined ? null : (
          <span className="block text-xs text-sketch-faint">
            {text?.colorName}
          </span>
        )}
      </span>
    </span>
  );
}
