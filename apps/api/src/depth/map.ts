import { depthInput } from "./input.ts";
import { scaleNearness, type NearnessMap } from "./measure.ts";
import type { DepthSession } from "./session.ts";

/**
 * The nearness map of the whole working photo: model input, one run, output
 * scaled over the photo (1 = near). Rejects when the run fails or answers
 * nothing usable.
 */
export async function depthMap(
  loaded: DepthSession,
  photo: Uint8Array,
): Promise<NearnessMap> {
  const input = await depthInput(photo);
  const tensor = new loaded.Tensor("float32", input.data, [
    1,
    3,
    input.height,
    input.width,
  ]);
  const output = (await loaded.session.run({ pixel_values: tensor }))[
    "predicted_depth"
  ];
  if (output === undefined) throw new Error("The model returned no depth.");
  const raw = output.data;
  if (
    !(raw instanceof Float32Array) ||
    raw.length !== input.width * input.height
  ) {
    throw new Error("The depth map does not match the input size.");
  }
  return scaleNearness(raw, input.width, input.height);
}
