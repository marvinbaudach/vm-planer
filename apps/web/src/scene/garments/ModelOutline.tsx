import { createPortal } from "@react-three/fiber";
import { Fragment } from "react";
import { Mesh, type Object3D } from "three";
import { SelectionOutline } from "./Outlined.tsx";

/** Every mesh below `root`, `root` included. */
export function meshesOf(root: Object3D): Object3D[] {
  const meshes: Object3D[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });
  return meshes;
}

type Props = {
  /** The cloned model whose meshes get the outline. */
  model: Object3D;
  active: boolean | undefined;
};

/**
 * The selection outline for a loaded model: the model is one `<primitive>`,
 * so each of its meshes gets the outline as a portal child, which is where
 * `Outlines` looks for the geometry it traces.
 */
export function ModelOutline({ model, active }: Props) {
  if (!active) return null;
  return (
    <>
      {meshesOf(model).map((mesh) => (
        <Fragment key={mesh.uuid}>
          {createPortal(<SelectionOutline active />, mesh)}
        </Fragment>
      ))}
    </>
  );
}
