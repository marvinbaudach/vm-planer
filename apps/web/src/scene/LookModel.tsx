import type { Fixture } from "@vm-planner/core";
import type { ReactNode } from "react";
import { useMemo } from "react";
import type { Object3D } from "three";
import { loadLookModel } from "./garments/model-loader.ts";
import { prepareModel } from "./garments/model-prep.ts";
import { ModelOutline } from "./garments/ModelOutline.tsx";
import { WithModel } from "./garments/WithModel.tsx";
import { fixtureTransform } from "./units.ts";

type Props = {
  url: string;
  fixture: Fixture;
  /** Drawn when the model fails to load. */
  fallback: ReactNode;
  outlined?: boolean;
};

type FigureProps = {
  scene: Object3D;
  fixture: Fixture;
  outlined?: boolean;
};

function Figure({ scene, fixture, outlined }: FigureProps) {
  const model = useMemo(() => prepareModel(scene), [scene]);
  const { position, rotationY } = fixtureTransform(fixture);
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      <primitive object={model} dispose={null} />
      <ModelOutline model={model} active={outlined} />
    </group>
  );
}

/**
 * A look GLB: mannequin plus outfit as one model, in metres with the origin on
 * the floor, standing where the mannequin fixture stands. Suspends while
 * loading (wrap it in `Suspense`); a failed load draws `fallback`.
 */
export function LookModel({ url, fixture, fallback, outlined }: Props) {
  return (
    <WithModel load={loadLookModel(url)} fallback={fallback}>
      {(scene) => (
        <Figure scene={scene} fixture={fixture} outlined={outlined} />
      )}
    </WithModel>
  );
}
