import { lazy, Suspense } from "react";
import type { AppState } from "./state/app-state.ts";
import { AppStateProvider } from "./state/AppStateProvider.tsx";
import { AppLayout } from "./ui/AppLayout.tsx";
import { LeftPanel } from "./ui/LeftPanel.tsx";
import { NarrowScreenHint } from "./ui/NarrowScreenHint.tsx";
import { NoWebGLFallback } from "./ui/NoWebGLFallback.tsx";
import { RightPanel } from "./ui/RightPanel.tsx";
import { SceneBoundary } from "./ui/SceneBoundary.tsx";
import { SceneKeys } from "./ui/SceneKeys.tsx";
import { SceneLoading } from "./ui/SceneLoading.tsx";
import { TopBar } from "./ui/TopBar.tsx";

// three.js and its helpers are most of the bundle: the panels render first, the scene follows.
const StoreCanvas = lazy(async () => {
  const { StoreCanvas } = await import("./scene/StoreCanvas.tsx");
  return { default: StoreCanvas };
});

type Props = {
  /** Detected once at startup (`supportsWebGL2`); without it only a text page is shown. */
  webgl2: boolean;
  /** Where the app starts, e.g. from a deep link; defaults to the standard start. */
  initialState?: AppState;
};

export function App({ webgl2, initialState }: Props) {
  if (!webgl2) return <NoWebGLFallback />;
  return (
    <AppStateProvider {...(initialState === undefined ? {} : { initialState })}>
      <SceneKeys />
      <AppLayout
        banner={<NarrowScreenHint />}
        top={<TopBar />}
        left={<LeftPanel />}
        scene={
          <SceneBoundary>
            <Suspense fallback={<SceneLoading />}>
              <StoreCanvas />
            </Suspense>
          </SceneBoundary>
        }
        right={<RightPanel />}
      />
    </AppStateProvider>
  );
}
