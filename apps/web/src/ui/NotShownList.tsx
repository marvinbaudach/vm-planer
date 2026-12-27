import type { Warning } from "@vm-planner/core";
import { notShownWarnings } from "../domain/not-shown.ts";
import styles from "./NotShownList.module.css";

type Props = { warnings: readonly Warning[] };

/** Pieces the store has no room for: capacity warnings that belong to no rule. */
export function NotShownList({ warnings }: Props) {
  const shown = notShownWarnings(warnings);
  return (
    <section>
      <h2>Not shown</h2>
      {shown.length === 0 ? (
        <p className={styles["empty"]}>Everything is on display.</p>
      ) : (
        <ul className={styles["list"]}>
          {shown.map((warning, index) => (
            <li key={`${String(index)}-${warning.message}`}>
              {warning.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
