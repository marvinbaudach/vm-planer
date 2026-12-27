import { Component, type ReactNode } from "react";
import styles from "./SceneBoundary.module.css";

type Props = { children: ReactNode };

type State = { failed: boolean };

/**
 * Keeps a failed 3D view from taking the panels with it: a rejected chunk
 * import (stale hash after a redeploy, flaky network) or a canvas creation
 * error would otherwise unmount the whole root. A rejected `lazy()` stays
 * rejected, so the only way back is a reload.
 */
export class SceneBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`The 3D view failed: ${reason}`);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={styles["failed"]} role="alert">
        <p className={styles["message"]}>
          The 3D view could not be loaded. The panels and examples still work.
        </p>
        <button
          type="button"
          className={styles["reload"]}
          onClick={() => {
            location.reload();
          }}
        >
          Reload page
        </button>
      </div>
    );
  }
}
