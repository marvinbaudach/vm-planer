import type { Region } from "@vm-planner/wall";

/**
 * 1..8 rings of 3..200 points, each `[x, y]` in fractions of the frame, four
 * decimals: outer borders and holes alike, to be filled with the even-odd rule.
 */
export type Outline = [number, number][][];

/** A box in fractions of the frame, the space of a detected entry's `x`, `width`, `y`, `height`. */
export type OutlineBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** One outline per box, in order; `undefined` where there is none. Never rejects. */
export type BoxOutliner = (
  boxes: readonly OutlineBox[],
) => Promise<(Outline | undefined)[]>;

/**
 * Starts embedding the frame crop of `photo` at once and returns the function
 * that outlines boxes once they are known, so the embedding runs while the
 * vision model is still answering.
 */
export type Outliner = (
  photo: Uint8Array,
  region: Region,
  signal?: AbortSignal,
) => BoxOutliner;
