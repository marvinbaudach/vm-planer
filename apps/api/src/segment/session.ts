import { existsSync } from "node:fs";
import { join } from "node:path";
import type { InferenceSession, Tensor } from "onnxruntime-node";
import { DECODER_FILE, ENCODER_FILE, INTRA_OP_THREADS } from "./config.ts";

/** The two model sessions and the module's tensor class (the module is loaded lazily). */
export type Sessions = {
  readonly encoder: InferenceSession;
  readonly decoder: InferenceSession;
  readonly Tensor: typeof Tensor;
};

/** Both model files are in `dir`. */
export function modelFilesPresent(dir: string): boolean {
  return [ENCODER_FILE, DECODER_FILE].every((file) =>
    existsSync(join(dir, file)),
  );
}

/**
 * Loads both models from `dir`. `onnxruntime-node` is imported here, not at the
 * top, so that a server whose binary does not load still starts. Rejects when a
 * file or the binary is missing or broken.
 */
export async function loadSessions(dir: string): Promise<Sessions> {
  const ort = await import("onnxruntime-node");
  const options = { intraOpNumThreads: INTRA_OP_THREADS };
  const [encoder, decoder] = await Promise.all([
    ort.InferenceSession.create(join(dir, ENCODER_FILE), options),
    ort.InferenceSession.create(join(dir, DECODER_FILE), options),
  ]);
  return { encoder, decoder, Tensor: ort.Tensor };
}
