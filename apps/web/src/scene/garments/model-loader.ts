import type { Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { warnAssetFailed } from "./AssetBoundary.tsx";

/** A load settles into one of these; it never rejects, so nothing throws through React. */
export type ModelResult =
  | { readonly status: "ready"; readonly scene: Object3D }
  | { readonly status: "failed" };

type Load = (url: string) => Promise<Object3D>;

/**
 * A load-once cache of models by URL. A failed load settles as `failed` and
 * warns once for its URL (naming `instead`, what is drawn in its place); a
 * promise that rejected would be thrown through React, which reports every
 * caught error to the console as an uncaught exception.
 */
export function createModelCache(
  load: Load,
  instead: string,
): (url: string) => Promise<ModelResult> {
  const cache = new Map<string, Promise<ModelResult>>();
  return (url) => {
    const cached = cache.get(url);
    if (cached) return cached;
    const settled = load(url).then(
      (scene): ModelResult => ({ status: "ready", scene }),
      (error: unknown): ModelResult => {
        warnAssetFailed(url, error, instead);
        return { status: "failed" };
      },
    );
    cache.set(url, settled);
    return settled;
  };
}

function loadGltf(url: string): Promise<Object3D> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.loadAsync(url).then((gltf) => gltf.scene);
}

/** Garment models: the template is drawn when one fails. */
export const loadGarmentModel = createModelCache(loadGltf, "the template");
/** Look models: the dressed mannequin is drawn when one fails. */
export const loadLookModel = createModelCache(
  loadGltf,
  "the dressed mannequin",
);
