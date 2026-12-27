import { Environment, Lightformer } from "@react-three/drei";
import { Suspense } from "react";
import { AssetBoundary } from "../garments/AssetBoundary.tsx";
import {
  ENVIRONMENT_FILE,
  FALLBACK_ENVIRONMENT_RESOLUTION,
} from "./constants.ts";

type Props = { intensity: number };

const QUARTER_TURN = Math.PI / 2;

/** A plain soft-box room: used while the HDRI loads and when it cannot be loaded. */
function NeutralEnvironment({ intensity }: Props) {
  return (
    <Environment
      frames={1}
      resolution={FALLBACK_ENVIRONMENT_RESOLUTION}
      environmentIntensity={intensity}
    >
      <Lightformer
        form="rect"
        intensity={2}
        position={[0, 5, 0]}
        rotation-x={QUARTER_TURN}
        scale={[10, 10, 1]}
      />
      <Lightformer
        form="rect"
        intensity={1}
        position={[-5, 2, 0]}
        rotation-y={QUARTER_TURN}
        scale={[10, 4, 1]}
      />
      <Lightformer
        form="rect"
        intensity={1}
        position={[5, 2, 0]}
        rotation-y={-QUARTER_TURN}
        scale={[10, 4, 1]}
      />
    </Environment>
  );
}

/**
 * The CC0 interior HDRI as image-based light. The room draws at once: until
 * the file arrives, and for good if it cannot be loaded, a neutral
 * soft-box environment lights it instead.
 */
export function EnvironmentMap({ intensity }: Props) {
  const neutral = <NeutralEnvironment intensity={intensity} />;
  return (
    <AssetBoundary
      url={ENVIRONMENT_FILE}
      fallback={neutral}
      instead="a neutral environment"
    >
      <Suspense fallback={neutral}>
        <Environment
          files={ENVIRONMENT_FILE}
          environmentIntensity={intensity}
        />
      </Suspense>
    </AssetBoundary>
  );
}
