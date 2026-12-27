import { useGLTF } from "@react-three/drei";
import { useEffect } from "react";
import type { Material, Mesh } from "three";

type Props = {
  url: string;
  position: readonly [number, number, number];
  /** Switches the glTF sheen on or off to see whether a renderer honours it. */
  sheenOn: boolean;
};

type SheenMaterial = Material & { sheen: number };

const hasSheen = (material: Material): material is SheenMaterial =>
  "sheen" in material && typeof material.sheen === "number";

/** Loads one normalised GLB and places its hook point at `position`. */
export function Garment({ url, position, sheenOn }: Props) {
  const gltf = useGLTF(url, false);

  useEffect(() => {
    gltf.scene.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
  }, [gltf]);

  useEffect(() => {
    gltf.scene.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      for (const material of [mesh.material].flat()) {
        if (!hasSheen(material)) continue;
        // Remember the file's sheen once; the toggle only scales it between 0 and that value.
        material.userData["fullSheen"] ??= material.sheen;
        material.sheen = sheenOn ? Number(material.userData["fullSheen"]) : 0;
        material.needsUpdate = true;
      }
    });
  }, [gltf, sheenOn]);

  return <primitive object={gltf.scene} position={position} />;
}
