import type { Unsupported } from "@vm-planner/core";
import styles from "./UnsupportedList.module.css";

type Props = { unsupported: readonly Unsupported[] };

export function UnsupportedList({ unsupported }: Props) {
  return (
    <section>
      <h2>Not supported yet</h2>
      {unsupported.length === 0 ? (
        <p className={styles["empty"]}>Every sentence was understood.</p>
      ) : (
        <ul className={styles["list"]}>
          {unsupported.map((item, index) => (
            <li
              key={`${String(index)}-${item.text}`}
              className={styles["item"]}
            >
              <q>{item.text}</q>
              <span className={styles["reason"]}>{item.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
