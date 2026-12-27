import styles from "./NoWebGLFallback.module.css";

/** Text-only page for browsers without WebGL2. */
export function NoWebGLFallback() {
  return (
    <main className={styles["page"]}>
      <h1>vm-planner</h1>
      <p>
        vm-planner arranges a fashion store from a presentation guideline and
        explains every placement.
      </p>
      <p>
        The 3D view needs WebGL 2, which this browser or device does not
        provide. Please open the page in a current desktop browser with hardware
        acceleration switched on.
      </p>
    </main>
  );
}
