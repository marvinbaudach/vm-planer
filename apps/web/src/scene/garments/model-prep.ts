import { Mesh, type Object3D } from "three";

/**
 * A copy of a loaded garment or look for the scene. The model keeps what the
 * pipeline baked into it: geometry, materials (texture, sheen) and textures
 * stay shared with the loader's cache and are never replaced or edited; the
 * copy only switches shadows on. `source` is left untouched.
 */
export function prepareModel(source: Object3D): Object3D {
  const copy = source.clone(true);
  copy.traverse((node) => {
    if (node instanceof Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  return copy;
}
