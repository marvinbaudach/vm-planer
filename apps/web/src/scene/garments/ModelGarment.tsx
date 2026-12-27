import type { ReactNode } from "react";
import { useMemo } from "react";
import type { Object3D } from "three";
import { Hanger } from "./Hanger.tsx";
import { loadGarmentModel } from "./model-loader.ts";
import { ModelOutline } from "./ModelOutline.tsx";
import { prepareModel } from "./model-prep.ts";
import { SHOULDER_DROP_M } from "./templates.ts";
import { WithModel } from "./WithModel.tsx";

type HangingProps = {
  scene: Object3D;
  outlined?: boolean;
};

function HangingModel({ scene, outlined }: HangingProps) {
  const model = useMemo(() => prepareModel(scene), [scene]);
  return (
    <>
      <group position={[0, -SHOULDER_DROP_M, 0]}>
        <primitive object={model} dispose={null} />
        <ModelOutline model={model} active={outlined} />
      </group>
      <Hanger />
    </>
  );
}

type Props = {
  url: string;
  /** Drawn when the model fails to load. */
  fallback: ReactNode;
  outlined?: boolean;
};

/**
 * A garment GLB (metres, hook point at the origin, as the pipeline writes it)
 * with the materials the pipeline baked into it. It hangs on the same hanger
 * as the templates, so its top edge sits at the hanger's shoulder line.
 * Suspends while loading (wrap it in `Suspense`); a failed load draws `fallback`.
 */
export function ModelGarment({ url, fallback, outlined }: Props) {
  return (
    <WithModel load={loadGarmentModel(url)} fallback={fallback}>
      {(scene) => <HangingModel scene={scene} outlined={outlined} />}
    </WithModel>
  );
}
