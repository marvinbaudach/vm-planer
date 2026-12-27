import styles from "./NarrowScreenHint.module.css";

/** Shown by CSS only below the desktop width; the markup is always there. */
export function NarrowScreenHint() {
  return (
    <p className={styles["hint"]} role="note">
      This planner is made for screens at least 1024 px wide. Please use a
      laptop or desktop.
    </p>
  );
}
