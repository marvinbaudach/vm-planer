import styles from "./SceneLoading.module.css";

/** Shown in the scene's place while the 3D code downloads. */
export function SceneLoading() {
  return (
    <div className={styles["loading"]} role="status">
      Loading the store…
    </div>
  );
}
