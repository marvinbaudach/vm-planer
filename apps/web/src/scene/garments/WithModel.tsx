import { use, type ReactNode } from "react";
import type { Object3D } from "three";
import type { ModelResult } from "./model-loader.ts";

type Props = {
  /** The cached, never-rejecting load of the model (see `model-loader.ts`). */
  load: Promise<ModelResult>;
  /** Drawn when the load failed; while it runs, wrap this in a `Suspense`. */
  fallback: ReactNode;
  children: (scene: Object3D) => ReactNode;
};

/** Suspends until the model is loaded, then renders `children` with its scene, or `fallback` if the load failed. */
export function WithModel({ load, fallback, children }: Props) {
  const result = use(load);
  return result.status === "ready" ? children(result.scene) : fallback;
}
