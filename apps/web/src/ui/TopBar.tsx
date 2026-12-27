import { FORMATS } from "@vm-planner/core";
import { presetZones, zoneTitle } from "../domain/preset-zones.ts";
import { MOODS, type Mood } from "../state/app-state.ts";
import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import { cx } from "./classes.ts";
import styles from "./TopBar.module.css";

const MOOD_LABELS: Readonly<Record<Mood, string>> = {
  boutique: "Boutique warm",
  daylight: "Daylight",
  evening: "Evening",
};

export function TopBar() {
  const { formatId, mood, cameraPreset } = useAppState();
  const dispatch = useAppDispatch();
  const presets = [
    { id: "overview" as const, label: "Overview" },
    ...presetZones(FORMATS[formatId]).map((zone) => ({
      id: zone,
      label: zoneTitle(zone),
    })),
  ];

  return (
    <div className={styles["bar"]}>
      <h1 className={styles["title"]}>Talvern</h1>
      <div className={styles["group"]} role="group" aria-label="Light mood">
        {MOODS.map((id) => (
          <button
            key={id}
            type="button"
            className={cx(styles["option"], id === mood && styles["active"])}
            aria-pressed={id === mood}
            onClick={() => {
              dispatch({ type: "setMood", mood: id });
            }}
          >
            {MOOD_LABELS[id]}
          </button>
        ))}
      </div>
      <div className={styles["group"]} role="group" aria-label="Camera">
        {presets.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={cx(
              styles["option"],
              id === cameraPreset && styles["active"],
            )}
            aria-pressed={id === cameraPreset}
            onClick={() => {
              dispatch({ type: "setCameraPreset", preset: id });
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
