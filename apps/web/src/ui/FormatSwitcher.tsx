import { FORMATS, type StoreFormatId } from "@vm-planner/core";
import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import { cx } from "./classes.ts";
import styles from "./FormatSwitcher.module.css";

/** Spec order, which differs from the order of the ids in core. */
const FORMAT_ORDER: readonly StoreFormatId[] = [
  "flagship",
  "shop-in-shop",
  "store",
];

export function FormatSwitcher() {
  const { formatId } = useAppState();
  const dispatch = useAppDispatch();
  return (
    <section>
      <h2>Store format</h2>
      <div className={styles["group"]} role="group" aria-label="Store format">
        {FORMAT_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            className={cx(
              styles["option"],
              id === formatId && styles["active"],
            )}
            aria-pressed={id === formatId}
            onClick={() => {
              dispatch({ type: "setFormat", formatId: id });
            }}
          >
            {FORMATS[id].name}
          </button>
        ))}
      </div>
    </section>
  );
}
