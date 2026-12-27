import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEPTH_FILE } from "../../src/depth/config.ts";
import type { DepthSession } from "../../src/depth/session.ts";
import { FakeTensor, type Feeds } from "./fake-sessions.ts";

export type FakeDepthOptions = {
  /** Awaited at the start of every run. */
  gate?: () => Promise<void>;
  /** A run rejects with the error this returns. */
  fails?: () => Error | undefined;
};

/**
 * A depth session that runs no model: it answers a map of the input's size,
 * far (raw 2) everywhere except a near block (raw 10) in the right half
 * between 20 % and 80 % of the height.
 */
export function fakeDepthSession(options: FakeDepthOptions = {}) {
  const feeds: Feeds[] = [];
  const session = {
    run: async (given: Feeds) => {
      feeds.push(given);
      await options.gate?.();
      const failure = options.fails?.();
      if (failure !== undefined) throw failure;
      const [, , height = 0, width = 0] = given["pixel_values"]?.dims ?? [];
      const data = new Float32Array(width * height).fill(2);
      for (let row = Math.floor(height * 0.2); row < height * 0.8; row += 1) {
        data.fill(10, row * width + width / 2, (row + 1) * width);
      }
      return {
        predicted_depth: new FakeTensor("float32", data, [1, height, width]),
      };
    },
  };
  return {
    loaded: { session, Tensor: FakeTensor } as unknown as DepthSession,
    feeds,
  };
}

/** A directory with the depth file present but empty: enough for `createDepthEstimator` when the session is injected. */
export function dummyDepthDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dummy-depth-"));
  writeFileSync(join(dir, DEPTH_FILE), "");
  return dir;
}
