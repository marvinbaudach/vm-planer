import { FORMATS } from "@vm-planner/core";
import { FIXTURE_TYPE_LABELS } from "../domain/reasons.ts";
import { zoneTitle } from "../domain/preset-zones.ts";
import { stepFixture, walkthroughOrder } from "../scene/camera/walkthrough.ts";
import { isFixtureView } from "../state/app-state.ts";
import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import styles from "./DetailViewControls.module.css";

/**
 * Over the scene while the camera is in a fixture's detail view: where we are
 * in the walkthrough, Previous and Next (they wrap around) and a way back to
 * the overview. Nothing in the overview or a zone view.
 */
export function DetailViewControls() {
  const { formatId, cameraPreset } = useAppState();
  const dispatch = useAppDispatch();
  if (!isFixtureView(cameraPreset)) return null;

  const format = FORMATS[formatId];
  const fixture = format.fixtures.find((f) => f.id === cameraPreset.fixtureId);
  const order = walkthroughOrder(format);
  const position = order.indexOf(cameraPreset.fixtureId) + 1;
  const step = (direction: 1 | -1): void => {
    const fixtureId = stepFixture(format, cameraPreset.fixtureId, direction);
    if (fixtureId === null) return;
    dispatch({
      type: "setCameraPreset",
      preset: { kind: "fixture", fixtureId },
    });
  };

  return (
    <nav className={styles["bar"]} aria-label="Detail view">
      <button
        type="button"
        className={styles["button"]}
        onClick={() => {
          step(-1);
        }}
      >
        Previous
      </button>
      <p className={styles["where"]} aria-live="polite">
        {fixture !== undefined &&
          `${zoneTitle(fixture.zone)} · ${FIXTURE_TYPE_LABELS[fixture.type]} · `}
        {position} of {order.length}
      </p>
      <button
        type="button"
        className={styles["button"]}
        onClick={() => {
          step(1);
        }}
      >
        Next
      </button>
      <button
        type="button"
        className={styles["button"]}
        aria-keyshortcuts="Escape"
        onClick={() => {
          dispatch({ type: "setCameraPreset", preset: "overview" });
        }}
      >
        Overview
      </button>
    </nav>
  );
}
