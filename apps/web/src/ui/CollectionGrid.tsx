import { useState } from "react";
import { catalog, type Product } from "@vm-planner/core";
import { categoryLabel } from "../domain/selector-label.ts";
import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import { cx } from "./classes.ts";
import styles from "./CollectionGrid.module.css";

/** Above this CIELAB lightness the swatch text is dark. */
const DARK_TEXT_LIGHTNESS = 55;

type ThumbnailProps = { product: Product };

/** The product image; a colour swatch with the category name when it fails. */
function Thumbnail({ product }: ThumbnailProps) {
  const [failed, setFailed] = useState(false);
  if (!failed) {
    return (
      <img
        className={styles["image"]}
        src={product.assets.thumbnailUrl}
        alt=""
        loading="lazy"
        onError={() => {
          setFailed(true);
        }}
      />
    );
  }
  return (
    <span
      className={cx(
        styles["swatch"],
        product.color.lightness > DARK_TEXT_LIGHTNESS
          ? styles["swatchLight"]
          : styles["swatchDark"],
      )}
      style={{ backgroundColor: product.color.hex }}
    >
      {categoryLabel(product.category)}
    </span>
  );
}

export function CollectionGrid() {
  const { selection } = useAppState();
  const dispatch = useAppDispatch();
  const selectedId = selection?.kind === "product" ? selection.productId : null;
  return (
    <section className={styles["section"]}>
      <h2>Collection</h2>
      <ul className={styles["grid"]}>
        {catalog.products.map((product) => (
          <li key={product.id}>
            <button
              type="button"
              className={cx(
                styles["item"],
                product.id === selectedId && styles["selected"],
              )}
              aria-pressed={product.id === selectedId}
              onClick={() => {
                dispatch({
                  type: "select",
                  selection: { kind: "product", productId: product.id },
                });
              }}
            >
              <Thumbnail product={product} />
              <span className={styles["name"]}>{product.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
