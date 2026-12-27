import { useProgress } from "@react-three/drei";
import { useEffect, useRef } from "react";
import { loadingLabel } from "./loading-progress.ts";

type Props = {
  /** The line to show, or null when nothing is loading. Called only when it changes. */
  onChange: (label: string | null) => void;
};

/**
 * Inside the canvas, where the loading manager's state is read, and renders
 * nothing: it reports the loading line out through `onChange`, so the line
 * itself can sit in the page.
 */
export function LoadingBridge({ onChange }: Props) {
  const { active, loaded, total } = useProgress();
  const reported = useRef<string | null>(null);

  useEffect(() => {
    const label = loadingLabel({ active, loaded, total });
    if (label === reported.current) return;
    reported.current = label;
    onChange(label);
  }, [active, loaded, total, onChange]);

  return null;
}
