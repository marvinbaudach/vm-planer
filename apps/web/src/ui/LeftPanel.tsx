import { CollectionGrid } from "./CollectionGrid.tsx";
import { FormatSwitcher } from "./FormatSwitcher.tsx";
import { GuidelineEditor } from "./GuidelineEditor.tsx";
import styles from "./LeftPanel.module.css";

export function LeftPanel() {
  return (
    <div className={styles["panel"]}>
      <FormatSwitcher />
      <CollectionGrid />
      <GuidelineEditor />
    </div>
  );
}
