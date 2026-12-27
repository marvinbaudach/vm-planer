import type { Tensor } from "onnxruntime-node";
import type { Region } from "@vm-planner/wall";
import { openImage } from "../image/open.ts";
import { readImageSize, regionToPixels } from "../image/region.ts";
import { ENCODER_SIDE } from "./config.ts";
import type { Sessions } from "./session.ts";

const RGB_CHANNELS = 3;

/** What the decoder needs of one frame crop. */
export type Embedding = {
  readonly tensor: Tensor;
  /** Size of the crop as the encoder saw it (longer side `ENCODER_SIDE`). */
  readonly width: number;
  readonly height: number;
};

/**
 * Runs the encoder on the frame crop of `photo`: the same pixels as the vision
 * call sees (no margin), resized so the longer side is `ENCODER_SIDE`, RGB 0..255.
 * Normalising and padding happen inside the model.
 */
export async function embedFrame(
  sessions: Sessions,
  photo: Uint8Array,
  region: Region,
): Promise<Embedding> {
  const rect = regionToPixels(region, await readImageSize(photo), 0);
  const { data, info } = await (
    await openImage(photo)
  )
    .rotate()
    .extract(rect)
    .resize({ width: ENCODER_SIDE, height: ENCODER_SIDE, fit: "inside" })
    .flatten({ background: "#ffffff" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== RGB_CHANNELS) {
    throw new Error(
      `Expected ${String(RGB_CHANNELS)} channels, got ${String(info.channels)}.`,
    );
  }
  const input = new sessions.Tensor("float32", Float32Array.from(data), [
    info.height,
    info.width,
    RGB_CHANNELS,
  ]);
  const output = (await sessions.encoder.run({ input_image: input }))[
    "image_embeddings"
  ];
  if (output === undefined)
    throw new Error("The encoder returned no embedding.");
  return { tensor: output, width: info.width, height: info.height };
}
