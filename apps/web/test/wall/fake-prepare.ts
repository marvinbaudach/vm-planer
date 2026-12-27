import type { Arrangement, Figure, Fixture, Region } from "@vm-planner/wall";
import type { RefImage } from "../../src/wall/api.ts";
import type { PrepareRender } from "../../src/wall/step3/render-inputs.ts";
import { pngBlob } from "./fake-api.ts";

export type PrepareCall = {
  readonly photo: Blob;
  readonly region: Region;
  readonly fixtures: readonly Fixture[];
  readonly figure?: Figure;
};

export type FakePrepare = {
  readonly prepare: PrepareRender;
  readonly calls: PrepareCall[];
  /** Makes the next call reject, as a canvas that cannot be drawn would. */
  readonly failNext: () => void;
};

/** A stand-in for the canvas export: records its input, answers a sketch blob, `refs` and `arrangement`. */
export function createFakePrepare(
  refs: readonly RefImage[] = [],
  arrangement: Arrangement = [],
): FakePrepare {
  const calls: PrepareCall[] = [];
  let fail = false;
  return {
    calls,
    failNext: () => {
      fail = true;
    },
    prepare: (input) => {
      calls.push(input);
      if (fail) {
        fail = false;
        return Promise.reject(new Error("no canvas"));
      }
      return Promise.resolve({ sketch: pngBlob("sketch"), refs, arrangement });
    },
  };
}
