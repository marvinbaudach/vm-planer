import { useEffect } from "react";
import { useAppDispatch, useAppState } from "../state/AppStateProvider.tsx";
import { keyAction } from "./scene-keys.ts";

/**
 * The page's one keyboard listener for the scene: `Esc` and the arrow keys
 * (see `keyAction`). It renders nothing and lives outside the lazy canvas, so
 * it works while the 3D view loads or has failed.
 */
export function SceneKeys() {
  const state = useAppState();
  const dispatch = useAppDispatch();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const action = keyAction(state, event);
      if (action === null) return;
      if (event.key !== "Escape") event.preventDefault();
      dispatch(action);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [state, dispatch]);

  return null;
}
