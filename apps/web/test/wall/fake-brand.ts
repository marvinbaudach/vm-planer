import type { Region, VersionSign } from "@vm-planner/wall";
import type { BrandPicture } from "../../src/wall/step3/brand-picture.ts";
import { pngBlob } from "./fake-api.ts";

export type BrandCall = {
  readonly picture: Blob;
  readonly sign: VersionSign;
  readonly region: Region;
};

/** What a marking fake answers: this text, in a PNG blob. */
export const BRANDED = "branded";

export type FakeBrand = {
  readonly brandPicture: BrandPicture;
  readonly calls: BrandCall[];
  /** From now on the answer is the marked blob `BRANDED`, not the picture it was handed. */
  readonly mark: () => void;
  /** Makes the next call reject, as a canvas or an SVG that fails would. */
  readonly failNext: () => void;
  /** Makes the next call wait; the returned function lets it answer. */
  readonly holdNext: () => () => void;
};

/** A stand-in for the canvas: records its input and answers the picture it was handed. */
export function createFakeBrand(): FakeBrand {
  const calls: BrandCall[] = [];
  let fail = false;
  let marked = false;
  let hold: Promise<void> | null = null;
  return {
    calls,
    mark: () => {
      marked = true;
    },
    failNext: () => {
      fail = true;
    },
    holdNext: () => {
      let release: () => void = () => undefined;
      hold = new Promise((resolve) => {
        release = resolve;
      });
      return release;
    },
    brandPicture: async (input) => {
      calls.push(input);
      const waiting = hold;
      hold = null;
      await waiting;
      if (fail) {
        fail = false;
        throw new Error("no canvas");
      }
      return marked ? pngBlob(BRANDED) : input.picture;
    },
  };
}
