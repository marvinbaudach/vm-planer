import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import styles from "./ErrorBanner.module.css";

/** The failure copy of the last request, with a dismiss button; the arrangement stays as it was. */
export function ErrorBanner() {
  const { status } = useAppState();
  const dispatch = useAppDispatch();
  if (status.kind !== "error") return null;
  return (
    <div className={styles["banner"]} role="alert">
      <p className={styles["message"]}>{status.message}</p>
      <button
        type="button"
        className={styles["dismiss"]}
        onClick={() => {
          dispatch({ type: "dismissError" });
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
