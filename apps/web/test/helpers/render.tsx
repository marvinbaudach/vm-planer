import { render } from "@testing-library/react";
import { useEffect, type ReactElement } from "react";
import {
  createInitialState,
  type AppState,
} from "../../src/state/app-state.ts";
import {
  AppStateProvider,
  useAppState,
} from "../../src/state/AppStateProvider.tsx";

type StateProbeProps = { onState: (state: AppState) => void };

function StateProbe({ onState }: StateProbeProps) {
  const state = useAppState();
  useEffect(() => {
    onState(state);
  });
  return null;
}

/** Renders `ui` inside the provider; `state()` is always the latest state. */
export function renderWithState(
  ui: ReactElement,
  initialState: AppState = createInitialState(),
) {
  let latest: AppState | null = null;
  const view = render(
    <AppStateProvider initialState={initialState}>
      {ui}
      <StateProbe
        onState={(state) => {
          latest = state;
        }}
      />
    </AppStateProvider>,
  );
  return {
    ...view,
    state: (): AppState => {
      if (!latest) throw new Error("state probe not rendered");
      return latest;
    },
  };
}
