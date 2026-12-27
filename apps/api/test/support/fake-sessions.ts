import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DECODER_FILE, ENCODER_FILE } from "../../src/segment/config.ts";
import type { Sessions } from "../../src/segment/session.ts";

/** Stands in for onnxruntime's Tensor: it only remembers what it was made of. */
export class FakeTensor {
  readonly type: string;
  readonly data: Float32Array;
  readonly dims: readonly number[];
  constructor(type: string, data: Float32Array, dims: readonly number[]) {
    this.type = type;
    this.data = data;
    this.dims = dims;
  }
}

export type Feeds = Record<string, FakeTensor>;

export type FakeSessionOptions = {
  /** Awaited at the start of every encoder run. */
  encoderGate?: () => Promise<void>;
  /** Awaited at the start of every decoder run. */
  decoderGate?: () => Promise<void>;
  /** An encoder run rejects with the error this returns. */
  encoderFails?: () => Error | undefined;
};

/** The object the fake decoder marks in its best mask, in fractions of the mask. */
export type Fill = { x0: number; y0: number; x1: number; y1: number };

const DEFAULT_FILL: Fill = { x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 };

/**
 * Sessions that run no model: the encoder answers an embedding tensor, the
 * decoder answers four masks of the size it was asked for. The third one (the
 * highest IoU) is set inside `fill`, the others are empty.
 */
export function fakeSessions(
  options: FakeSessionOptions = {},
  fill: Fill = DEFAULT_FILL,
) {
  const encoderFeeds: Feeds[] = [];
  const decoderFeeds: Feeds[] = [];
  const sessions = {
    Tensor: FakeTensor,
    encoder: {
      run: async (feeds: Feeds) => {
        encoderFeeds.push(feeds);
        await options.encoderGate?.();
        const failure = options.encoderFails?.();
        if (failure !== undefined) throw failure;
        return {
          image_embeddings: new FakeTensor("float32", new Float32Array(1), [1]),
        };
      },
    },
    decoder: {
      run: async (feeds: Feeds) => {
        decoderFeeds.push(feeds);
        await options.decoderGate?.();
        const [height = 0, width = 0] = feeds["orig_im_size"]?.data ?? [];
        const area = width * height;
        const masks = new Float32Array(4 * area).fill(-1);
        for (
          let y = Math.round(fill.y0 * height);
          y < fill.y1 * height;
          y += 1
        ) {
          const from = 2 * area + y * width;
          masks.fill(
            1,
            from + Math.round(fill.x0 * width),
            from + Math.round(fill.x1 * width),
          );
        }
        return {
          masks: new FakeTensor("float32", masks, [1, 4, height, width]),
          iou_predictions: new FakeTensor(
            "float32",
            Float32Array.of(0.1, 0.2, 0.9, 0.3),
            [1, 4],
          ),
        };
      },
    },
  };
  return {
    sessions: sessions as unknown as Sessions,
    encoderFeeds,
    decoderFeeds,
  };
}

/** A directory with both model files present but empty: enough for `createOutliner` when the sessions are injected. */
export function dummyModelDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dummy-models-"));
  writeFileSync(join(dir, ENCODER_FILE), "");
  writeFileSync(join(dir, DECODER_FILE), "");
  return dir;
}

/** A promise settled from outside. */
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
