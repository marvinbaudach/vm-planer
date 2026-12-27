import { isAccessory, productText, type Product } from "@vm-planner/wall";
import { useRef, type ReactElement } from "react";
import { useLang } from "../lang.ts";
import { Block } from "./Block.tsx";
import { PRODUCT_DRAG_TYPE } from "./drag.ts";
import type { Held } from "./held.ts";
import { COLLECTION_TEXT } from "./text.ts";

type Props = {
  /** The brand the block is headed with. */
  readonly brand: string;
  /** The products of the active collection. */
  readonly products: readonly Product[];
  /** A slot is selected: a click goes there, else to the next free slot. */
  readonly slotSelected: boolean;
  readonly onPlace: (productId: string) => void;
  /** The product the pointer or the keyboard is on, or is dragging; `null` when none. */
  readonly onHold: (held: Held | null) => void;
};

const HEADING_ID = "collection-heading";
const ACCESSORIES_ID = "collection-accessories-heading";

/**
 * The collection block of step 2: a click places the product on the selected slot (else the next
 * free one), and a
 * product can be dragged onto any slot of the sketch. What the pointer or focus is on, or what
 * is dragged, is reported to `onHold`, so the sketch can show where it would land.
 */
export function Collection({
  brand,
  products,
  slotSelected,
  onPlace,
  onHold,
}: Props): ReactElement {
  const lang = useLang();
  const t = COLLECTION_TEXT[lang];
  // A browser sends mouse-out and blur to the tile once a drag has started from it; the drag
  // keeps its hold until it ends.
  const dragging = useRef(false);
  const hold = (next: Held | null): void => {
    if (!dragging.current) {
      onHold(next);
    }
  };
  const garments = products.filter(({ category }) => !isAccessory(category));
  const accessories = products.filter(({ category }) => isAccessory(category));
  const tile = (product: Product): ReactElement => {
    const text = productText(product, lang);
    return (
      <li key={product.id} className="min-w-0">
        <button
          type="button"
          draggable
          onMouseEnter={() => {
            hold({ productId: product.id, by: "hover" });
          }}
          onMouseLeave={() => {
            hold(null);
          }}
          onFocus={() => {
            hold({ productId: product.id, by: "hover" });
          }}
          onBlur={() => {
            hold(null);
          }}
          onDragStart={(event) => {
            event.dataTransfer.setData(PRODUCT_DRAG_TYPE, product.id);
            event.dataTransfer.effectAllowed = "copy";
            dragging.current = true;
            onHold({ productId: product.id, by: "drag" });
          }}
          onDragEnd={() => {
            dragging.current = false;
            onHold(null);
          }}
          onClick={() => {
            onPlace(product.id);
          }}
          className="group block w-full cursor-grab break-words p-0 text-left hyphens-auto active:cursor-grabbing"
        >
          <span
            className="block h-[76px] overflow-hidden outline outline-1 outline-transparent transition group-hover:shadow-[0_2px_10px_rgb(0_0_0/0.4)] group-hover:outline-accent group-active:brightness-95"
            style={{
              backgroundImage: `url(${product.imageUrl})`,
              backgroundSize: "4000% 4000%",
              backgroundPosition: "0 0",
            }}
          >
            <img
              src={product.imageUrl}
              alt=""
              draggable={false}
              className="h-full w-full object-contain transition group-hover:scale-105"
            />
          </span>
          <span className="mt-1 block text-xs transition-colors group-hover:text-accent">
            {text.name}
          </span>{" "}
          <span className="block text-xs text-muted">{text.colorName}</span>
          {text.fabric !== undefined && (
            <>
              {" "}
              <span className="block text-xs text-muted">{text.fabric}</span>
            </>
          )}
        </button>
      </li>
    );
  };
  return (
    <Block id={HEADING_ID} title={t.title(brand)}>
      <ul aria-labelledby={HEADING_ID} className="mt-3 grid grid-cols-3 gap-3">
        {garments.map(tile)}
      </ul>
      {accessories.length > 0 && (
        <>
          <h3 id={ACCESSORIES_ID} className="mt-4 text-xs text-muted">
            {t.accessories}
          </h3>
          <ul
            aria-labelledby={ACCESSORIES_ID}
            className="mt-2 grid grid-cols-3 gap-3"
          >
            {accessories.map(tile)}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-muted">
        {slotSelected ? t.hintWithSlot : t.hintWithoutSlot}
      </p>
    </Block>
  );
}
