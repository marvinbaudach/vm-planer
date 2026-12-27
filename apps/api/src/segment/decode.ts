import { MASK_CANDIDATES, MASK_SIDE } from "./config.ts";
import type { Embedding } from "./embed.ts";
import type { Sessions } from "./session.ts";
import type { OutlineBox } from "./types.ts";

/** A binary mask, row-major, non-zero = object. */
export type Mask = {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
};

const LABEL_TOP_LEFT = 2;
const LABEL_BOTTOM_RIGHT = 3;
const PROMPT_SIZE = 256;

/** The size of the masks for an embedding: its longer side becomes `MASK_SIDE`. */
export function maskSize(embedding: Embedding): {
  width: number;
  height: number;
} {
  const scale = MASK_SIDE / Math.max(embedding.width, embedding.height);
  return {
    width: Math.max(1, Math.round(embedding.width * scale)),
    height: Math.max(1, Math.round(embedding.height * scale)),
  };
}

/**
 * The mask of the object inside `box`: the decoder proposes `MASK_CANDIDATES`
 * masks for the box (two corner points in the encoder's pixel space), and the
 * one with the highest predicted IoU wins.
 */
export async function decodeBox(
  sessions: Sessions,
  embedding: Embedding,
  box: OutlineBox,
): Promise<Mask> {
  const { Tensor } = sessions;
  const size = maskSize(embedding);
  const corners = [
    box.x * embedding.width,
    box.y * embedding.height,
    (box.x + box.width) * embedding.width,
    (box.y + box.height) * embedding.height,
  ];
  const outputs = await sessions.decoder.run({
    image_embeddings: embedding.tensor,
    point_coords: new Tensor("float32", Float32Array.from(corners), [1, 2, 2]),
    point_labels: new Tensor(
      "float32",
      Float32Array.from([LABEL_TOP_LEFT, LABEL_BOTTOM_RIGHT]),
      [1, 2],
    ),
    mask_input: new Tensor(
      "float32",
      new Float32Array(PROMPT_SIZE * PROMPT_SIZE),
      [1, 1, PROMPT_SIZE, PROMPT_SIZE],
    ),
    has_mask_input: new Tensor("float32", Float32Array.of(0), [1]),
    orig_im_size: new Tensor(
      "float32",
      Float32Array.of(size.height, size.width),
      [2],
    ),
  });
  const masks = outputs["masks"]?.data;
  const scores = outputs["iou_predictions"]?.data;
  if (!(masks instanceof Float32Array) || !(scores instanceof Float32Array)) {
    throw new Error("The decoder returned no masks.");
  }
  const area = size.width * size.height;
  if (
    scores.length !== MASK_CANDIDATES ||
    masks.length !== MASK_CANDIDATES * area
  ) {
    throw new Error("The decoder returned masks of an unexpected size.");
  }
  let best = 0;
  scores.forEach((score, index) => {
    if (score > (scores[best] ?? -Infinity)) best = index;
  });
  const logits = masks.subarray(best * area, (best + 1) * area);
  return {
    data: Uint8Array.from(logits, (value) => (value > 0 ? 1 : 0)),
    ...size,
  };
}
