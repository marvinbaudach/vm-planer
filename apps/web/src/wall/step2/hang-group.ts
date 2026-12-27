/** How a piece of a hanging group faces: the viewer, or side-on along the rail. */
export type HangFacing = "front" | "side";

/** One piece of a hanging group: its left edge and width, as fractions of the slot's width. */
export type HangPiece = {
  readonly facing: HangFacing;
  readonly left: number;
  readonly width: number;
};

/**
 * A hanging section as it looks on a shop rail seen from the front. `pieces` are back to front:
 * the leftmost, which hangs facing the viewer under `hanging_front`, is last. `frame` is the box
 * the frontal piece is drawn in; a piece seen from the side is as long as that piece.
 */
export type HangGroup = {
  readonly frame: { readonly left: number; readonly width: number };
  readonly pieces: readonly HangPiece[];
};

/** A piece seen from the side is this wide, as a fraction of the slot. */
export const SIDE_PIECE = 0.17;
/** The frontal piece is at most this wide; it gives way as the side pieces need room. */
export const FRONT_MAX = 0.8;
/** The frontal piece is never narrower than this; the side pieces then draw closer instead. */
export const FRONT_MIN = 0.45;
/** Side pieces next to a frontal piece are at most this far apart (their left edges); closer overlaps. */
export const SIDE_PITCH_MAX = 0.14;
/** Side pieces of a group that has no frontal piece are at most this far apart. */
export const SIDE_ONLY_PITCH_MAX = 0.24;

const centred = (width: number): number => (1 - width) / 2;

/** The left edges of `count` side pieces from `start`, `pitch` apart. */
const sideLefts = (start: number, count: number, pitch: number): number[] =>
  Array.from({ length: count }, (_, index) => start + index * pitch);

/**
 * The pieces of a group of `quantity`, in fractions of the slot's width, the whole group inside
 * the slot and centred in it. Under `hanging_front` the first piece faces the viewer and the other
 * `quantity − 1` stand to its right, side-on; the frontal piece shrinks, then the side pieces
 * close up, as the quantity grows. Under `hanging_side` all pieces are side-on, evenly spaced.
 * The frame of a group seen from the side is the one the same quantity has facing front, so
 * switching the display keeps the length of the garment.
 */
export function hangGroup(
  display: "hanging_front" | "hanging_side",
  quantity: number,
): HangGroup {
  const sides = Math.max(quantity - 1, 0);
  const frontWidth =
    sides === 0
      ? FRONT_MAX
      : Math.min(
          FRONT_MAX,
          Math.max(FRONT_MIN, 1 - SIDE_PIECE - (sides - 1) * SIDE_PITCH_MAX),
        );
  const frontPitch =
    sides <= 1
      ? 0
      : Math.min(SIDE_PITCH_MAX, (1 - frontWidth - SIDE_PIECE) / (sides - 1));
  const frontTotal =
    frontWidth + (sides === 0 ? 0 : SIDE_PIECE + (sides - 1) * frontPitch);
  const frame = { left: centred(frontTotal), width: frontWidth };
  if (display === "hanging_side") {
    const pitch =
      quantity <= 1
        ? 0
        : Math.min(SIDE_ONLY_PITCH_MAX, (1 - SIDE_PIECE) / (quantity - 1));
    const start = centred(SIDE_PIECE + (quantity - 1) * pitch);
    return {
      frame,
      pieces: sideLefts(start, quantity, pitch)
        .map((left) => ({ facing: "side" as const, left, width: SIDE_PIECE }))
        .reverse(),
    };
  }
  const first = frame.left + frontWidth;
  return {
    frame,
    pieces: [
      ...sideLefts(first, sides, frontPitch)
        .map((left) => ({ facing: "side" as const, left, width: SIDE_PIECE }))
        .reverse(),
      { facing: "front", left: frame.left, width: frontWidth },
    ],
  };
}
