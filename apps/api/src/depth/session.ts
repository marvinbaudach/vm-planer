import { existsSync } from "node:fs";
import { join } from "node:path";
import type { InferenceSession, Tensor } from "onnxruntime-node";
import { DEPTH_FILE, DEPTH_THREADS } from "./config.ts";

/** The depth session and the module's tensor class (the module is loaded lazily). */
export type DepthSession = {
  readonly session: InferenceSession;
  readonly Tensor: typeof Tensor;
};

/** The model file is in `dir`. */
export function depthFilePresent(dir: string): boolean {
  return existsSync(join(dir, DEPTH_FILE));
}

/**
 * Loads the model from `dir`. `onnxruntime-node` is imported here, not at the
 * top, so that a server whose binary does not load still starts. The CPU memory
 * arena is off: it would keep every run's peak resident. Rejects when the file
 * or the binary is missing or broken.
 */
export async function loadDepthSession(dir: string): Promise<DepthSession> {
  const ort = await import("onnxruntime-node");
  const session = await ort.InferenceSession.create(join(dir, DEPTH_FILE), {
    intraOpNumThreads: DEPTH_THREADS,
    enableCpuMemArena: false,
  });
  return { session, Tensor: ort.Tensor };
}
