import { Canvas } from "@react-three/fiber";
import { useState } from "react";
import { ruleEffects } from "../domain/rule-effects.ts";
import { DetailViewControls } from "../ui/DetailViewControls.tsx";
import { LoadingBridge } from "../ui/LoadingBridge.tsx";
import { LoadingLine } from "../ui/LoadingLine.tsx";
import { emphasisedRuleId } from "../state/app-state.ts";
import {
  useAppDispatch,
  useAppState,
  useDerived,
} from "../state/AppStateProvider.tsx";
import { FAR_M, FIELD_OF_VIEW_DEG, NEAR_M } from "./camera/presets.ts";
import styles from "./StoreCanvas.module.css";
import { emphasisOf } from "./selection.ts";
import { StoreScene } from "./StoreScene.tsx";

const MIN_DPR = 1;
const MAX_DPR = 1.5;

/**
 * Fills its grid cell. State is read here, once, and passed into the canvas as
 * props: the scene never depends on React context crossing the renderer.
 */
export function StoreCanvas() {
  const view = useDerived();
  const state = useAppState();
  const { selection, mood, cameraPreset, cameraRequest } = state;
  const dispatch = useAppDispatch();
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const emphasis = emphasisOf(ruleEffects(view), emphasisedRuleId(state));
  return (
    <div className={styles["canvas"]}>
      <Canvas
        shadows="percentage"
        flat
        // The composer multisamples its own buffer; the default framebuffer's MSAA would be wasted.
        gl={{ antialias: false }}
        dpr={[MIN_DPR, MAX_DPR]}
        onPointerMissed={() => {
          dispatch({ type: "select", selection: null });
        }}
        camera={{
          fov: FIELD_OF_VIEW_DEG,
          near: NEAR_M,
          far: FAR_M,
        }}
      >
        <LoadingBridge onChange={setLoadingLabel} />
        <StoreScene
          view={view}
          mood={mood}
          cameraPreset={cameraPreset}
          cameraRequest={cameraRequest}
          selection={selection}
          emphasis={emphasis}
          onSelect={(next) => {
            dispatch({ type: "select", selection: next });
          }}
          onOpenFixture={(fixtureId) => {
            dispatch({
              type: "setCameraPreset",
              preset: { kind: "fixture", fixtureId },
            });
          }}
        />
      </Canvas>
      <LoadingLine label={loadingLabel} />
      <DetailViewControls />
    </div>
  );
}
