import type { ReactNode } from "react";
import styles from "./AppLayout.module.css";

type Props = {
  top: ReactNode;
  left: ReactNode;
  /** The 3D view; the canvas mounts here and fills the whole region. */
  scene: ReactNode;
  right: ReactNode;
  /** A banner above the whole layout, e.g. the narrow-screen hint. */
  banner?: ReactNode;
};

export function AppLayout({ top, left, scene, right, banner }: Props) {
  return (
    <div className={styles["root"]}>
      {banner}
      <div className={styles["frame"]}>
        <header className={styles["top"]}>{top}</header>
        <aside className={styles["left"]} aria-label="Collection and guideline">
          {left}
        </aside>
        <main className={styles["scene"]}>{scene}</main>
        <aside className={styles["right"]} aria-label="Rules and explanations">
          {right}
        </aside>
      </div>
    </div>
  );
}
